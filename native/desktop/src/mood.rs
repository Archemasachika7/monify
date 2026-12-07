//! Two market panels from the Market Lab ideas: MOOD (trend, movement and range of the main index, plus the
//! fear gauge) and SECT (sector indices against the main index). Both describe the past only.
use crate::charts::{self, Chart, Series};
use crate::store::{Load, Loaded, Store};
use crate::theme;
use crate::widgets::{Memo, direction, empty, muted, note, num, pct, readout, stats};
use eframe::egui::{Id, RichText, Sense, Ui, vec2};
use monify_engine::commands::{Market, market_of, short};
use monify_engine::regime::{Regime, ema, regime, versus, words};
use std::sync::Arc;

/// (index, fear gauge) for the market of `symbol`.
fn pair_for(symbol: &str) -> (&'static str, &'static str) {
    match market_of(symbol) {
        Market::India => ("^NSEI", "^INDIAVIX"),
        Market::Us => ("^GSPC", "^VIX"),
    }
}

const INDIA_SECTORS: [(&str, &str); 10] = [
    ("^NSEBANK", "Bank"),
    ("^CNXIT", "IT"),
    ("^CNXAUTO", "Auto"),
    ("^CNXPHARMA", "Pharma"),
    ("^CNXFMCG", "FMCG"),
    ("^CNXMETAL", "Metal"),
    ("^CNXENERGY", "Energy"),
    ("^CNXREALTY", "Realty"),
    ("^CNXPSUBANK", "PSU Bank"),
    ("^CNXINFRA", "Infrastructure"),
];
const US_SECTORS: [(&str, &str); 10] = [
    ("XLK", "Technology"),
    ("XLF", "Financials"),
    ("XLV", "Health care"),
    ("XLY", "Consumer discretionary"),
    ("XLP", "Consumer staples"),
    ("XLE", "Energy"),
    ("XLI", "Industrials"),
    ("XLB", "Materials"),
    ("XLU", "Utilities"),
    ("XLRE", "Real estate"),
];

fn sectors_for(symbol: &str) -> &'static [(&'static str, &'static str)] {
    match market_of(symbol) {
        Market::India => &INDIA_SECTORS,
        Market::Us => &US_SECTORS,
    }
}

/// The tickers MOOD or SECT need, so they can load before the window opens.
pub fn needs(code: &str, symbol: &str) -> Vec<&'static str> {
    let (index, fear) = pair_for(symbol);
    match code {
        "MOOD" => vec![index, fear],
        _ => std::iter::once(index)
            .chain(sectors_for(symbol).iter().map(|s| s.0))
            .collect(),
    }
}

/// (ticker, name, (own return, return minus the index)).
type SectorMove = (&'static str, &'static str, Option<(f64, f64)>);

#[derive(Default)]
pub struct MoodView {
    reading: Memo<Option<Regime>>,
    days: usize,
    moves: Memo<Vec<SectorMove>>,
}

fn get(store: &mut Store, symbol: &str) -> Load<Arc<Loaded>> {
    store.history(symbol)
}

pub fn mood(ui: &mut Ui, id: Id, symbol: &str, view: &mut MoodView, store: &mut Store) {
    let (index_name, fear_name) = pair_for(symbol);
    let index = match get(store, index_name) {
        Load::Ready(found) => found,
        Load::Loading => return empty(ui, &format!("Loading {index_name}…"), true),
        Load::Failed(message) => return empty(ui, &message, false),
    };
    let fear = match get(store, fear_name) {
        Load::Ready(found) => Some(found),
        Load::Loading => return empty(ui, &format!("Loading {fear_name}…"), true),
        Load::Failed(_) => None,
    };
    let bars = &index.history.bars;
    let key = format!(
        "{} {}",
        index.version,
        fear.as_ref().map_or(0, |f| f.version)
    );
    let reading = view.reading.get(&key, || {
        let hlc: Vec<(f64, f64, f64)> = bars.iter().map(|b| (b.high, b.low, b.close)).collect();
        let vix: Vec<f64> = fear
            .as_ref()
            .map(|f| f.history.bars.iter().map(|b| b.close).collect())
            .unwrap_or_default();
        regime(&hlc, &vix)
    });
    let Some(r) = reading.clone() else {
        return empty(
            ui,
            &format!("{index_name} needs at least 210 sessions for a reading."),
            false,
        );
    };
    let [trend, movement, range] = words(&r);
    // Neutral ink: green and red are kept for gains and losses.
    readout(ui, trend, theme::ink(), &format!("{movement} · {range}"));
    let mut items = vec![
        (
            "Close vs 200-day average",
            pct(r.close / r.ema200 - 1.0, 1),
            "Above zero means the index is above its 200-day exponential average",
        ),
        (
            "50-day average, 10-day change",
            pct(r.slope50, 2),
            "How fast the 50-day exponential average is rising or falling",
        ),
        (
            "Directness, 10 days",
            num(r.efficiency, 2),
            "Net move divided by the sum of daily moves. 1 is a straight line; under 0.25 is choppy",
        ),
        (
            "Daily range (ATR 14)",
            pct(r.atr_pct, 2),
            "Average true range over 14 sessions, as a share of the close",
        ),
        (
            "Range vs last year",
            format!("{:.0}th pct", r.atr_rank * 100.0),
            "Where today's daily range sits among the last year's readings",
        ),
    ];
    if let Some((level, change, rank)) = r.vix {
        items.push((
            if fear_name == "^VIX" {
                "VIX"
            } else {
                "India VIX"
            },
            format!("{} ({}, 5d)", num(level, 2), pct(change, 1)),
            "The options market's expected volatility. Higher means more fear",
        ));
        items.push((
            "VIX vs last year",
            format!("{:.0}th pct", rank * 100.0),
            "Where today's reading sits among the last year's",
        ));
    }
    stats(ui, &items);

    let closes: Vec<f64> = bars.iter().map(|b| b.close).collect();
    let start = closes.len().saturating_sub(252);
    let tail = |values: Vec<f64>| values[start..].to_vec();
    let chart = Chart {
        labels: bars[start..].iter().map(|b| b.day.to_string()).collect(),
        series: vec![
            Series {
                name: short(index_name),
                color: theme::ink(),
                values: closes[start..].to_vec(),
                dashed: false,
            },
            Series {
                name: "50-day average",
                color: theme::BLUE,
                values: tail(ema(&closes, 50)),
                dashed: false,
            },
            Series {
                name: "200-day average",
                color: theme::ORANGE,
                values: tail(ema(&closes, 200)),
                dashed: true,
            },
        ],
        ..Default::default()
    };
    let height = (ui.available_height() - 40.0).max(110.0);
    charts::lines(ui, id.with("mood"), height, chart, |v| num(v, 0));
    note(
        ui,
        &format!(
            "{} sessions through {}. Ranks use the last {} sessions. This describes the past; it is not a forecast.",
            bars.len(),
            bars.last().map_or(String::new(), |b| b.day.to_string()),
            r.window
        ),
    );
}

/// Returns a sector ticker if the user picks one.
pub fn sectors(
    ui: &mut Ui,
    symbol: &str,
    view: &mut MoodView,
    store: &mut Store,
) -> Option<String> {
    if view.days == 0 {
        view.days = 5;
    }
    let (index_name, _) = pair_for(symbol);
    let list = sectors_for(symbol);
    let index = match get(store, index_name) {
        Load::Ready(found) => found,
        Load::Loading => {
            empty(ui, &format!("Loading {index_name}…"), true);
            return None;
        }
        Load::Failed(message) => {
            empty(ui, &message, false);
            return None;
        }
    };
    let mut loaded = Vec::new();
    let mut waiting = 0;
    for (ticker, name) in list {
        match get(store, ticker) {
            Load::Ready(found) => loaded.push((*ticker, *name, Some(found))),
            Load::Failed(_) => loaded.push((*ticker, *name, None)),
            Load::Loading => waiting += 1,
        }
    }
    if waiting > 0 {
        empty(
            ui,
            &format!(
                "Loading sectors: {} of {}",
                list.len() - waiting,
                list.len()
            ),
            true,
        );
        return None;
    }
    ui.horizontal_wrapped(|ui| {
        ui.label(muted("Period"));
        crate::widgets::choice(
            ui,
            &mut view.days,
            &[(1, "1 day"), (5, "1 week"), (21, "1 month")],
        );
    });
    let key = loaded.iter().fold(
        format!("{} {}", view.days, index.version),
        |key, (t, _, f)| format!("{key} {t}{}", f.as_ref().map_or(0, |f| f.version)),
    );
    let days = view.days;
    let moves = view.moves.get(&key, || {
        let mut rows: Vec<_> = loaded
            .iter()
            .map(|(t, n, f)| {
                (
                    *t,
                    *n,
                    f.as_ref()
                        .and_then(|f| versus(&f.history.bars, &index.history.bars, days)),
                )
            })
            .collect();
        rows.sort_by(|a, b| {
            let gap = |r: &Option<(f64, f64)>| r.map_or(f64::NEG_INFINITY, |r| r.1);
            gap(&b.2).total_cmp(&gap(&a.2))
        });
        rows
    });
    let widest = moves
        .iter()
        .filter_map(|r| r.2.map(|m| m.1.abs()))
        .fold(0.0005, f64::max);
    let mut picked = None;
    let row_height = ((ui.available_height() - 50.0) / moves.len() as f32).clamp(20.0, 30.0);
    // The number column is as wide as the longest possible reading, so a full-length bar never reaches it.
    let font = eframe::egui::FontId::proportional(13.0);
    let number_width = ui
        .painter()
        .layout_no_wrap(
            "−00.0% vs index, −00.0% own".into(),
            font.clone(),
            theme::ink(),
        )
        .size()
        .x
        + 16.0;
    for (ticker, name, result) in moves {
        let (rect, response) =
            ui.allocate_exact_size(vec2(ui.available_width(), row_height), Sense::click());
        let painter = ui.painter();
        let label_width = (rect.width() * 0.3).clamp(80.0, 170.0);
        painter.text(
            rect.left_center() + vec2(4.0, 0.0),
            eframe::egui::Align2::LEFT_CENTER,
            *name,
            font.clone(),
            theme::ink(),
        );
        let half = ((rect.width() - label_width - number_width) / 2.0).max(10.0);
        let middle = rect.left() + label_width + half;
        painter.line_segment(
            [
                eframe::egui::pos2(middle, rect.top() + 3.0),
                eframe::egui::pos2(middle, rect.bottom() - 3.0),
            ],
            eframe::egui::Stroke::new(1.0, theme::muted()),
        );
        let text = match result {
            Some((own, gap)) => {
                let width = (gap.abs() / widest) as f32 * half;
                let (left, right) = if *gap >= 0.0 {
                    (middle, middle + width)
                } else {
                    (middle - width, middle)
                };
                let bar = eframe::egui::Rect::from_min_max(
                    eframe::egui::pos2(left, rect.top() + row_height * 0.25),
                    eframe::egui::pos2(right.max(left + 1.0), rect.bottom() - row_height * 0.25),
                );
                painter.rect_filled(bar, 2.0, direction(*gap));
                format!("{} vs index, {} own", signed(*gap), signed(*own))
            }
            None => "No data".into(),
        };
        painter.text(
            rect.right_center() - vec2(4.0, 0.0),
            eframe::egui::Align2::RIGHT_CENTER,
            text,
            eframe::egui::FontId::proportional(12.0),
            theme::muted(),
        );
        if response
            .on_hover_text(format!("Open {} on a price chart", short(ticker)))
            .clicked()
        {
            picked = Some(ticker.to_string());
        }
    }
    ui.add_space(4.0);
    ui.label(RichText::new(format!(
        "Return over the last {} shared sessions minus {}'s. Sorted from strongest to weakest. Click a row to chart it. Past moves only.",
        days,
        short(index_name)
    )).color(theme::muted()).size(12.0));
    picked
}

fn signed(value: f64) -> String {
    let text = pct(value, 1);
    if value > 0.0 {
        format!("+{text}")
    } else {
        text
    }
}
