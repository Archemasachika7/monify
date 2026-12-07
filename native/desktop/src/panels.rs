//! The Desk's panels. Every calculation comes from the shared engine.
use crate::charts::{self, Band, Chart, Series};
use crate::store::{Load, Loaded, Store};
use crate::theme;
use crate::widgets::{
    Background, Memo, change, choice, empty, grouped, money, muted, note, num, pct, readout, stats,
};
use crate::workspace::Pane;
use eframe::egui::{
    Align2, Button, Color32, FontId, Id, Rect, RichText, Sense, TextEdit, Ui, pos2, vec2,
};
use monify_engine::commands::{INDIA, Market, US, default_peer, market_of, short};
use monify_engine::correlation::{Correlation, correlation_matrix};
use monify_engine::data::{Day, History, log_returns};
use monify_engine::forecast::{Forecast, Record, forecast};
use monify_engine::options::{OptionInput, OptionKind, black_scholes, implied_vol};
use monify_engine::pairs::{Pair, Verdict, pair_analysis};
use monify_engine::risk::{
    Distribution, Performance, VarBacktest, backtest_var, distribution, performance,
};
use monify_engine::scenarios::{ScenarioOptions, Scenarios, bootstrap_paths};
use monify_engine::structure::{Structure, structure};
use monify_engine::volatility::{
    CONE_WINDOWS, ConeRow, VolModel, rolling_vol, vol_cone, volatility,
};
use std::sync::Arc;

#[derive(Clone, Copy, PartialEq)]
enum VolView {
    Cone,
    History,
    Models,
}

#[derive(Clone, Copy, PartialEq)]
enum TailView {
    Test,
    Shape,
}

struct VolResult {
    cone: Vec<ConeRow>,
    rolling: Vec<(Day, f64)>,
    models: Vec<(&'static str, Option<f64>, Option<f64>)>,
}

type Average = (&'static str, Color32, Vec<[f64; 2]>);
const FIELDS: [&str; 6] = [
    "Spot",
    "Strike",
    "Days left",
    "Volatility %",
    "Rate %",
    "Market price",
];

/// What the user chose in one pane, plus its saved results.
pub struct View {
    range: usize,
    /// Show swing labels, breaks of structure and open gaps on the price chart.
    structure: bool,
    marks: Memo<Structure>,
    /// MODEL – FORECAST: off until the user turns it on.
    forecast_on: bool,
    forecast: Background<Result<Forecast, String>>,
    mood: crate::mood::MoodView,
    /// The stock and range the price chart was last fitted to.
    fitted: String,
    averages: Memo<Vec<Average>>,
    performance: Memo<Option<Performance>>,
    vol_view: VolView,
    vol: Memo<VolResult>,
    tail_view: TailView,
    tail: Memo<(Option<Distribution>, Option<VarBacktest>)>,
    horizon: usize,
    paths: usize,
    past_trend: bool,
    scenarios: Background<Option<Scenarios>>,
    pair: Memo<Option<Pair>>,
    correlation: Memo<Option<Correlation>>,
    option_symbol: String,
    option_kind: OptionKind,
    option: [String; 6],
}

impl Default for View {
    fn default() -> Self {
        Self {
            range: 126,
            structure: true,
            marks: Memo::default(),
            // Test builds only: MONIFY_TEST_FORECAST=1 starts every pane with the forecast on.
            forecast_on: cfg!(feature = "test-hooks")
                && std::env::var_os("MONIFY_TEST_FORECAST").is_some(),
            forecast: Background::default(),
            mood: Default::default(),
            fitted: String::new(),
            averages: Memo::default(),
            performance: Memo::default(),
            vol_view: VolView::Cone,
            vol: Memo::default(),
            tail_view: TailView::Test,
            tail: Memo::default(),
            horizon: 63,
            paths: 4_000,
            past_trend: false,
            scenarios: Background::default(),
            pair: Memo::default(),
            correlation: Memo::default(),
            option_symbol: String::new(),
            option_kind: OptionKind::Call,
            option: Default::default(),
        }
    }
}

/// Shows a message and returns nothing until the history is ready.
fn ready(ui: &mut Ui, store: &mut Store, symbol: &str) -> Option<Arc<Loaded>> {
    match store.history(symbol) {
        Load::Ready(loaded) => return Some(loaded),
        Load::Loading => empty(ui, &format!("Loading {symbol}…"), true),
        Load::Failed(message) => {
            empty(ui, &message, false);
            ui.vertical_centered(|ui| {
                if ui.button("Try again").clicked() {
                    store.retry_histories();
                }
            });
        }
    }
    None
}

/// Draws a panel. Returns a ticker if the user chose one inside it.
pub fn show(
    ui: &mut Ui,
    id: Id,
    pane: &Pane,
    view: &mut View,
    store: &mut Store,
) -> Option<String> {
    let symbol = pane.symbol.as_str();
    match pane.code.as_str() {
        "CORR" => return correlation(ui, symbol, view, store),
        "MOOD" => crate::mood::mood(ui, id, symbol, &mut view.mood, store),
        "SECT" => return crate::mood::sectors(ui, symbol, &mut view.mood, store),
        "NEWS" => crate::news::news(ui, symbol, store),
        "ASK" => crate::news::ask(ui, id, symbol, store),
        "PAIR" => pair(ui, id, pane, view, store),
        code => {
            let loaded = ready(ui, store, symbol)?;
            let key = format!("{symbol} {}", loaded.version);
            let id = id.with((code, symbol));
            match code {
                "GP" => price(ui, id, &key, &loaded, view, store),
                "VOL" => vol(ui, id, &key, &loaded, view),
                "DIST" => tail(ui, id, &key, &loaded, view),
                "MC" => scenarios(ui, id, &key, &loaded, view),
                _ => option(ui, id, &loaded, view),
            }
        }
    }
    None
}

/// Trading days the MODEL – FORECAST shows.
const FORECAST_STEPS: usize = 20;

/// One line saying how the model did on this stock’s past, in plain words (same words as the web app).
fn record_text(record: &Record, steps: usize) -> String {
    let verdict = if record.beats_flat() {
        "It missed by less than the guess “the price stays the same”"
    } else {
        "It did no better than the guess “the price stays the same”"
    };
    format!(
        "Tested on {} past {steps}-day stretches of this stock: average miss {:.1}%, against {:.1}% for “no change”. Direction right {:.0}% of the time. {verdict}.",
        record.tests,
        record.model_miss * 100.0,
        record.flat_miss * 100.0,
        record.direction * 100.0
    )
}

/// Space left for a chart after saving room for what goes below it.
fn chart_height(ui: &Ui, below: f32) -> f32 {
    (ui.available_height() - below).max(110.0)
}

fn source_name(source: &str) -> &str {
    match source {
        "angel-one" => "Angel One",
        "yahoo" => "Yahoo Finance",
        "alpaca-iex" => "Alpaca IEX",
        "alpaca-sip" => "Alpaca SIP",
        other => other,
    }
}

fn price(ui: &mut Ui, id: Id, key: &str, loaded: &Arc<Loaded>, view: &mut View, store: &Store) {
    let bars = &loaded.history.bars;
    let Some(last) = bars.last() else { return };
    ui.horizontal_wrapped(|ui| {
        ui.label(RichText::new(grouped(last.close, 2)).font(theme::bold(18.0)));
        if let Some(before) = bars.len().checked_sub(2).map(|i| bars[i].close) {
            change(ui, (last.close / before - 1.0) * 100.0);
        }
        choice(
            ui,
            &mut view.range,
            &[(63, "3M"), (126, "6M"), (252, "1Y"), (504, "2Y")],
        );
        ui.checkbox(&mut view.structure, "Structure")
            .on_hover_text("Swing highs and lows (HH, HL, LH, LL), closes past the last swing (BOS with the trend, CHoCH against it) and three-bar gaps still open. These describe what price already did; a swing is only known two bars later.");
        ui.checkbox(&mut view.forecast_on, "MODEL – FORECAST")
            .on_hover_text("A small open model (IBM Granite TinyTimeMixer) guesses the next 20 trading days from five years of past closes, on this computer. The range comes from how wrong it was on this stock’s own past. Often wrong. Practice only, not advice.");
    });
    let forecast = view.forecast_on.then(|| {
        let (client, symbol) = (store.client(), loaded.history.symbol.clone());
        view.forecast
            .get(ui.ctx(), &format!("{key} forecast"), move || {
                let chart = client.chart_range(&symbol, "5YD").map_err(|e| e.message)?;
                let closes: Vec<f64> = chart.bars.iter().map(|bar| bar.close).collect();
                forecast(&closes, FORECAST_STEPS)
            })
    });
    let forecast = forecast.map(|found| found.map(|(result, _)| result));
    let drawn = match forecast {
        Some(Some(Ok(found))) => Some(found),
        _ => None,
    };
    let averages = view.averages.get(key, || {
        let closes: Vec<f64> = bars.iter().map(|bar| bar.close).collect();
        vec![
            ("20-day average", theme::BLUE, charts::average(&closes, 20)),
            (
                "50-day average",
                theme::ORANGE,
                charts::average(&closes, 50),
            ),
            (
                "200-day average",
                theme::GREEN,
                charts::average(&closes, 200),
            ),
        ]
    });
    // Fit again when a forecast appears or goes, so the days ahead are in view.
    let shown = format!(
        "{} {} {}",
        loaded.history.symbol,
        view.range,
        drawn.is_some()
    );
    let fit = view.fitted != shown;
    view.fitted = shown;
    let marks = view.structure.then(|| {
        view.marks.get(key, || {
            let hlc: Vec<(f64, f64, f64)> = bars
                .iter()
                .map(|bar| (bar.high, bar.low, bar.close))
                .collect();
            structure(&hlc)
        })
    });
    charts::candles(
        ui,
        id,
        chart_height(ui, 92.0),
        loaded,
        averages,
        (marks, drawn),
        (view.range, fit),
    );
    match forecast {
        Some(None) => note(ui, "Running the forecast model on five years of closes…"),
        Some(Some(Err(problem))) => note(ui, &format!("MODEL – FORECAST: {problem}")),
        Some(Some(Ok(found))) => note(
            ui,
            &format!(
                "A model’s guess from past prices — often wrong. Practice only, not advice. {}",
                record_text(&found.record, FORECAST_STEPS)
            ),
        ),
        None => {}
    }

    let range = view.range;
    let result = view.performance.get(&format!("{key} {range}"), || {
        let closes: Vec<f64> = bars[bars.len().saturating_sub(range + 1)..]
            .iter()
            .map(|bar| bar.close)
            .collect();
        performance(&closes)
    });
    if let Some(p) = result {
        let sharpe = p.sharpe.map_or("—".into(), |value| num(value, 2));
        stats(
            ui,
            &[
                ("Return", pct(p.total_return, 1), ""),
                ("Annual volatility", pct(p.annual_vol, 1), ""),
                ("Max drawdown", pct(p.max_drawdown, 1), ""),
                (
                    "Sharpe, zero rate",
                    sharpe,
                    "Past return per unit of risk, assuming a 0% risk-free rate",
                ),
            ],
        );
    }
    let source = loaded
        .source
        .as_deref()
        .map_or(String::new(), |name| format!(" from {}", source_name(name)));
    note(
        ui,
        &format!(
            "Completed sessions through {}{source}. Returns exclude reinvested dividends.",
            last.day
        ),
    );
}

fn vol(ui: &mut Ui, id: Id, key: &str, loaded: &Loaded, view: &mut View) {
    let bars = &loaded.history.bars;
    let result = view.vol.get(key, || VolResult {
        cone: vol_cone(bars, &CONE_WINDOWS, VolModel::YangZhang),
        rolling: rolling_vol(bars, 20, VolModel::YangZhang),
        models: VolModel::ALL
            .iter()
            .map(|model| {
                (
                    model.label(),
                    volatility(bars, 20, *model),
                    volatility(bars, 60, *model),
                )
            })
            .collect(),
    });
    let cone = &result.cone;
    let Some(now) = cone
        .iter()
        .find(|row| row.window == 20)
        .filter(|_| cone.len() >= 2)
    else {
        let text = format!(
            "Volatility needs about 60 completed sessions. This stock has {}.",
            bars.len()
        );
        return empty(ui, &text, false);
    };
    let about = format!(
        "20-session volatility, above {:.0}% of its readings",
        now.percentile * 100.0
    );
    readout(ui, &pct(now.now, 1), theme::ink(), &about);
    ui.horizontal(|ui| {
        let options = [
            (VolView::Cone, "Cone"),
            (VolView::History, "History"),
            (VolView::Models, "Models"),
        ];
        choice(ui, &mut view.vol_view, &options);
    });
    let height = chart_height(ui, 56.0);
    let whole = |value: f64| pct(value, 0);
    let pick = |value: fn(&ConeRow) -> f64| cone.iter().map(value).collect::<Vec<f64>>();
    match view.vol_view {
        VolView::Cone => {
            let chart = Chart {
                labels: cone
                    .iter()
                    .map(|row| format!("{} days", row.window))
                    .collect(),
                series: vec![
                    Series {
                        name: "Now",
                        color: theme::ORANGE,
                        values: pick(|r| r.now),
                        dashed: false,
                    },
                    Series {
                        name: "Median",
                        color: theme::BLUE,
                        values: pick(|r| r.median),
                        dashed: true,
                    },
                ],
                bands: vec![
                    Band {
                        name: "Full range",
                        low: pick(|r| r.min),
                        high: pick(|r| r.max),
                        strength: 0.12,
                    },
                    Band {
                        name: "Middle half",
                        low: pick(|r| r.q25),
                        high: pick(|r| r.q75),
                        strength: 0.25,
                    },
                ],
                ..Default::default()
            };
            charts::lines(ui, id.with("cone"), height, chart, whole);
        }
        VolView::History => {
            let values = result.rolling.iter().map(|point| point.1).collect();
            let chart = Chart {
                labels: result
                    .rolling
                    .iter()
                    .map(|point| point.0.to_string())
                    .collect(),
                series: vec![Series {
                    name: "20-session volatility",
                    color: theme::BLUE,
                    values,
                    dashed: false,
                }],
                ..Default::default()
            };
            charts::lines(ui, id.with("history"), height, chart, whole);
        }
        VolView::Models => {
            let show = |value: Option<f64>| value.map_or("—".into(), |value| pct(value, 1));
            let grid = eframe::egui::Grid::new(id.with("models"))
                .striped(true)
                .min_col_width(90.0);
            grid.show(ui, |ui| {
                for title in ["Estimator", "20 days", "60 days"] {
                    ui.label(muted(title));
                }
                ui.end_row();
                for (label, month, quarter) in &result.models {
                    ui.label(*label);
                    ui.label(show(*month));
                    ui.label(show(*quarter));
                    ui.end_row();
                }
            });
        }
    }
    note(
        ui,
        "Annualized. The cone and history use Yang-Zhang, which includes overnight gaps. Rolling windows overlap, so the cone has fewer independent readings than it appears.",
    );
}

fn tail(ui: &mut Ui, id: Id, key: &str, loaded: &Loaded, view: &mut View) {
    let bars = &loaded.history.bars;
    let (shape, test) = view.tail.get(key, || {
        let returns = log_returns(bars);
        let days: Vec<Day> = bars[1..].iter().map(|bar| bar.day).collect();
        (
            distribution(&returns, 31),
            backtest_var(&returns, &days, 250, 0.05),
        )
    });
    let count = bars.len() - 1;
    let Some(shape) = shape else {
        let text = format!(
            "Tail risk needs at least 60 daily returns with some movement. This stock has {count}."
        );
        return empty(ui, &text, false);
    };
    match (view.tail_view, test) {
        (TailView::Test, Some(test)) => {
            let rejected = test.p_value < 0.05;
            let verdict = if rejected {
                "VaR model rejected"
            } else {
                "VaR model not rejected"
            };
            let about = format!("{} breaches, {:.1} expected", test.breaches, test.expected);
            readout(
                ui,
                verdict,
                if rejected { theme::WARN } else { theme::ink() },
                &about,
            );
        }
        _ => {
            let about = format!(
                "moved more than 3 standard deviations. A normal curve expects {:.1}.",
                shape.normal_beyond3
            );
            readout(ui, &format!("{} days", shape.beyond3), theme::ink(), &about);
        }
    }
    ui.horizontal(|ui| {
        choice(
            ui,
            &mut view.tail_view,
            &[(TailView::Test, "VaR test"), (TailView::Shape, "Shape")],
        )
    });
    let height = chart_height(ui, 90.0);
    match (view.tail_view, test) {
        (TailView::Shape, _) => charts::histogram(ui, id.with("shape"), height, &shape.bins),
        (TailView::Test, None) => {
            ui.label(format!("The VaR test needs at least 310 daily returns. This stock has {count}. Choose Shape."));
        }
        (TailView::Test, Some(test)) => {
            let points = &test.points;
            let breaches = points
                .iter()
                .enumerate()
                .filter(|(_, p)| p.breach)
                .map(|(i, p)| [i as f64, p.actual])
                .collect();
            let actual = points.iter().map(|p| p.actual).collect();
            let limit = points.iter().map(|p| p.limit).collect();
            let chart = Chart {
                labels: points.iter().map(|p| p.day.to_string()).collect(),
                series: vec![
                    Series {
                        name: "Daily return",
                        color: theme::BLUE,
                        values: actual,
                        dashed: false,
                    },
                    Series {
                        name: "95% VaR limit",
                        color: theme::ORANGE,
                        values: limit,
                        dashed: false,
                    },
                ],
                marks: Some(("Breach", breaches)),
                include_zero: true,
                ..Default::default()
            };
            charts::lines(ui, id.with("test"), height, chart, |value| pct(value, 1));
        }
    }
    let p_value = test.as_ref().map_or("—".into(), |test| {
        if test.p_value < 0.001 {
            "<0.001".into()
        } else {
            format!("{:.3}", test.p_value)
        }
    });
    stats(
        ui,
        &[
            (
                "Skew",
                num(shape.skew, 2),
                "Negative means the larger surprises were falls",
            ),
            (
                "Excess kurtosis",
                num(shape.excess_kurtosis, 2),
                "Above zero means fatter tails than a normal curve",
            ),
            ("Worst day", pct(shape.worst, 1), ""),
            (
                "Kupiec p-value",
                p_value,
                "Below 0.05 rejects the VaR model",
            ),
        ],
    );
    note(
        ui,
        "Each limit uses only the 250 returns before that day. Kupiec’s test checks how many breaches occur, not whether they cluster. Passing does not prove the model is right.",
    );
}

fn scenarios(ui: &mut Ui, id: Id, key: &str, loaded: &Arc<Loaded>, view: &mut View) {
    let bars = &loaded.history.bars;
    let Some(last) = bars.last() else { return };
    ui.horizontal_wrapped(|ui| {
        choice(
            ui,
            &mut view.horizon,
            &[(21, "1M"), (63, "3M"), (126, "6M")],
        );
        ui.separator();
        choice(
            ui,
            &mut view.paths,
            &[(4_000, "4,000 paths"), (100_000, "1,00,000 paths")],
        );
        ui.separator();
        choice(
            ui,
            &mut view.past_trend,
            &[(false, "No trend"), (true, "Past trend")],
        );
    });
    let count = bars.len() - 1;
    if count < 100 {
        return empty(
            ui,
            &format!("Scenarios need at least 100 daily returns. This stock has {count}."),
            false,
        );
    }
    let (horizon, paths, keep_drift) = (view.horizon, view.paths, view.past_trend);
    let key = format!("{key} {horizon} {paths} {keep_drift}");
    let data = loaded.clone();
    let found = view.scenarios.get(ui.ctx(), &key, move || {
        let options = ScenarioOptions {
            paths,
            keep_drift,
            ..ScenarioOptions::new(horizon)
        };
        bootstrap_paths(&log_returns(&data.history.bars), &options)
    });
    let Some((result, time)) = found else {
        return empty(ui, "Working out the scenarios…", true);
    };
    let Some(result) = result else {
        return empty(ui, "These scenarios could not be worked out.", false);
    };
    let level = |value: fn(&monify_engine::scenarios::Band) -> f64| -> Vec<f64> {
        result
            .bands
            .iter()
            .map(|band| value(band) * last.close)
            .collect()
    };
    let chart = Chart {
        labels: (0..=horizon)
            .map(|day| {
                if day == 0 {
                    "Today".into()
                } else {
                    format!("Day {day}")
                }
            })
            .collect(),
        series: vec![Series {
            name: "Median",
            color: theme::BLUE,
            values: level(|b| b.p50),
            dashed: false,
        }],
        bands: vec![
            Band {
                name: "5th to 95th",
                low: level(|b| b.p5),
                high: level(|b| b.p95),
                strength: 0.12,
            },
            Band {
                name: "25th to 75th",
                low: level(|b| b.p25),
                high: level(|b| b.p75),
                strength: 0.25,
            },
        ],
        ..Default::default()
    };
    charts::lines(ui, id, chart_height(ui, 94.0), chart, |value| {
        grouped(value, usize::from(value < 100.0))
    });
    stats(
        ui,
        &[
            ("Paths ending lower", pct(result.chance_of_loss, 0), ""),
            (
                "Falling 10% from a peak",
                pct(result.chance_of_drawdown10, 0),
                "Share of simulated paths",
            ),
            (
                "95% VaR",
                pct(result.var95, 1),
                "Loss exceeded in 5% of simulated paths",
            ),
            (
                "95% shortfall",
                pct(result.shortfall95, 1),
                "Average loss in the worst 5% of paths",
            ),
        ],
    );
    let trend = if keep_drift {
        " Past trend assumes the recent average return continues, which is often wrong."
    } else {
        ""
    };
    note(
        ui,
        &format!(
            "{} paths built from {count} past returns in {time:.1} ms, in runs averaging 10 days. This is a scenario range, not a forecast: it cannot contain a shock worse than its history.{trend}",
            grouped(paths as f64, 0)
        ),
    );
}

fn pair(ui: &mut Ui, id: Id, pane: &Pane, view: &mut View, store: &mut Store) {
    let symbol = pane.symbol.as_str();
    let other = peer(pane);
    if market_of(symbol) != market_of(other) {
        return empty(
            ui,
            "Both tickers must trade in the same market. Try HDFCBANK ICICIBANK PAIR.",
            false,
        );
    }
    // Start loading both stocks at the same time.
    store.history(other);
    let Some(left) = ready(ui, store, symbol) else {
        return;
    };
    let Some(right) = ready(ui, store, other) else {
        return;
    };
    let key = format!("{symbol} {} {other} {}", left.version, right.version);
    let result = view
        .pair
        .get(&key, || pair_analysis(&left.history, &right.history, 504));
    let Some((result, last)) = result
        .as_ref()
        .and_then(|found| Some((found, found.z_scores.last()?)))
    else {
        return empty(
            ui,
            "Pairs need at least 120 shared sessions, and the prices must not be identical.",
            false,
        );
    };
    let none = result.verdict == Verdict::None;
    let (verdict, color) = match result.verdict {
        Verdict::Cointegrated => ("Cointegrated at 5%", theme::ink()),
        Verdict::Weak => ("Weak evidence (10%)", theme::WARN),
        Verdict::None => ("No cointegration found", theme::WARN),
    };
    let about = format!(
        "{} against {}, spread z-score {}",
        short(symbol),
        short(other),
        num(last.1, 2)
    );
    readout(ui, verdict, color, &about);
    let values = result.z_scores.iter().map(|point| point.1).collect();
    let chart = Chart {
        labels: result
            .z_scores
            .iter()
            .map(|point| point.0.to_string())
            .collect(),
        series: vec![Series {
            name: "Spread z-score",
            color: theme::BLUE,
            values,
            dashed: false,
        }],
        lines: vec![(2.0, "+2"), (0.0, "Mean"), (-2.0, "−2")],
        ..Default::default()
    };
    charts::lines(
        ui,
        id.with((symbol, other)),
        chart_height(ui, 94.0),
        chart,
        |value| num(value, 1),
    );
    let half_life = result
        .half_life
        .filter(|_| !none)
        .map_or("—".into(), |days| format!("{days:.0} days"));
    let hedge = format!(
        "{}’s log price change per unit of log price change in {}",
        short(symbol),
        short(other)
    );
    stats(
        ui,
        &[
            ("Hedge ratio (log)", num(result.hedge_ratio, 2), &hedge),
            (
                "ADF statistic",
                format!(
                    "{} (5%: {})",
                    num(result.t_stat, 2),
                    num(result.critical.five, 2)
                ),
                "Below the 5% value suggests the spread returns to its mean",
            ),
            (
                "Half-life",
                half_life,
                "Shown only with some evidence of mean reversion",
            ),
            (
                "Return correlation",
                result.correlation.map_or("—".into(), |value| num(value, 2)),
                "",
            ),
        ],
    );
    let warning = if none {
        " Without cointegration, a large z-score is not a sign the gap will close."
    } else {
        ""
    };
    note(
        ui,
        &format!(
            "{} shared sessions, {} to {}. The hedge ratio and z-scores use the whole period, so past signals here are not a backtest.{warning} Swapping the two tickers can change the result.",
            result.z_scores.len(),
            result.z_scores[0].0,
            last.0
        ),
    );
}

/// The 12 tickers in the correlation panel, always including this one.
fn sample(symbol: &str) -> Vec<&str> {
    let mut symbols = match market_of(symbol) {
        Market::India => INDIA.to_vec(),
        Market::Us => US.to_vec(),
    };
    if !symbols.contains(&symbol) {
        symbols.truncate(11);
        symbols.insert(0, symbol);
    }
    symbols
}

/// The second ticker in a pair.
fn peer(pane: &Pane) -> &str {
    if pane.peer.is_empty() {
        default_peer(&pane.symbol)
    } else {
        &pane.peer
    }
}

/// The tickers a panel needs, so they can load before the window opens.
pub fn needs(pane: &Pane) -> Vec<&str> {
    match pane.code.as_str() {
        "CORR" => sample(&pane.symbol),
        "PAIR" => vec![&pane.symbol, peer(pane)],
        code @ ("MOOD" | "SECT") => crate::mood::needs(code, &pane.symbol),
        "NEWS" | "ASK" => Vec::new(),
        _ => vec![&pane.symbol],
    }
}

fn correlation(ui: &mut Ui, symbol: &str, view: &mut View, store: &mut Store) -> Option<String> {
    let symbols = sample(symbol);
    let mut loaded = Vec::new();
    let mut missing = Vec::new();
    let mut waiting = false;
    for name in &symbols {
        match store.history(name) {
            Load::Ready(found) => loaded.push(found),
            Load::Failed(_) => missing.push(short(name)),
            Load::Loading => waiting = true,
        }
    }
    if waiting {
        let text = format!(
            "Loading price histories: {} of {}",
            loaded.len() + missing.len(),
            symbols.len()
        );
        empty(ui, &text, true);
        return None;
    }
    let key = loaded
        .iter()
        .map(|item| format!("{} {} ", item.history.symbol, item.version))
        .collect::<String>();
    let result = view.correlation.get(&key, || {
        let histories: Vec<&History> = loaded.iter().map(|item| &item.history).collect();
        correlation_matrix(&histories, 252)
    });
    let Some(result) = result else {
        empty(
            ui,
            "These stocks do not share enough sessions to compare.",
            false,
        );
        return None;
    };

    let names: Vec<&str> = result
        .order
        .iter()
        .map(|&i| loaded[i].history.symbol.as_str())
        .collect();
    let count = names.len();
    let readout_at = ui.cursor().min;
    ui.add_space(30.0);
    let width = ui.available_width();
    let label_width = (width * 0.2).clamp(70.0, 112.0);
    let cell = vec2(
        (width - label_width) / count as f32,
        (chart_height(ui, 46.0) / (count + 1) as f32).clamp(16.0, 34.0),
    );
    let size = vec2(width, cell.y * (count + 1) as f32);
    let (area, response) = ui.allocate_exact_size(size, Sense::hover());
    let cell_at = |row: usize, column: usize| {
        let x = area.left() + label_width + cell.x * column as f32;
        let y = area.top() + cell.y * (row + 1) as f32;
        Rect::from_min_size(pos2(x, y), cell).shrink(0.5)
    };
    let font = FontId::proportional((cell.x * 0.32).clamp(8.0, 12.0));
    let painter = ui.painter().with_clip_rect(area.intersect(ui.clip_rect()));
    let pointer = response.hover_pos();
    let mut hovered = None;
    for (column, name) in names.iter().enumerate() {
        let spot = cell_at(0, column).translate(vec2(0.0, -cell.y));
        let shown: String = short(name)
            .chars()
            .take(((cell.x / (font.size * 0.8)) as usize).max(2))
            .collect();
        painter.text(
            spot.center(),
            Align2::CENTER_CENTER,
            shown,
            font.clone(),
            theme::muted(),
        );
    }
    for (row, values) in result.matrix.iter().enumerate() {
        for (column, value) in values.iter().enumerate() {
            let spot = cell_at(row, column);
            if row == column {
                continue;
            }
            let tint = if *value < 0.0 {
                theme::ORANGE
            } else {
                theme::BLUE
            };
            painter.rect_filled(
                spot,
                2.0,
                theme::cell().lerp_to_gamma(tint, value.abs() as f32 * 0.85),
            );
            painter.text(
                spot.center(),
                Align2::CENTER_CENTER,
                num(*value, 2),
                font.clone(),
                theme::ink(),
            );
            if pointer.is_some_and(|at| spot.contains(at)) {
                hovered = Some((row, column, *value));
            }
        }
    }
    let mut picked = None;
    // Buttons are normally taller than these rows, which would move each name below its row.
    let spacing = ui.spacing().clone();
    ui.spacing_mut().interact_size.y = cell.y;
    ui.spacing_mut().button_padding.y = 0.0;
    for (row, name) in names.iter().enumerate() {
        let spot = Rect::from_min_size(
            pos2(area.left(), area.top() + cell.y * (row + 1) as f32),
            vec2(label_width - 4.0, cell.y),
        );
        let color = if *name == symbol {
            theme::FOCUS
        } else {
            theme::ink()
        };
        let button = Button::new(RichText::new(short(name)).size(12.0).color(color))
            .frame(false)
            .truncate();
        if ui
            .put(spot, button)
            .on_hover_text(format!("Show {name}"))
            .clicked()
        {
            picked = Some(name.to_string());
        }
    }
    *ui.spacing_mut() = spacing;

    let (value, about) = match hovered {
        Some((row, column, value)) => (
            value,
            format!("{} and {}", short(names[row]), short(names[column])),
        ),
        None => (
            result.average,
            "average correlation. Lower means holdings move more independently.".into(),
        ),
    };
    let space = Rect::from_min_size(readout_at, vec2(width, 28.0));
    ui.scope_builder(eframe::egui::UiBuilder::new().max_rect(space), |ui| {
        readout(ui, &num(value, 2), theme::ink(), &about);
    });
    ui.advance_cursor_after_rect(area);
    let gaps = if missing.is_empty() {
        String::new()
    } else {
        format!(" No data for {}.", missing.join(", "))
    };
    note(
        ui,
        &format!(
            "{} shared daily returns, {} to {}. Similar stocks are grouped together. Correlations often rise in a selloff.{gaps}",
            result.sessions, result.from, result.to
        ),
    );
    picked
}

fn option(ui: &mut Ui, id: Id, loaded: &Loaded, view: &mut View) {
    let history = &loaded.history;
    let Some(last) = history.bars.last() else {
        return;
    };
    let indian = market_of(&history.symbol) == Market::India;
    if view.option_symbol != history.symbol {
        let close = last.close;
        let step = match close {
            c if c > 5000.0 => 50.0,
            c if c > 1000.0 => 20.0,
            c if c > 250.0 => 10.0,
            _ => 5.0,
        };
        let vol = volatility(&history.bars, 20, VolModel::YangZhang).unwrap_or(0.25);
        view.option_symbol = history.symbol.clone();
        view.option = [
            format!("{close:.2}"),
            format!("{}", ((close / step).round() * step).max(step)),
            "30".into(),
            format!("{:.1}", vol * 100.0),
            if indian { "6.0".into() } else { "4.0".into() },
            String::new(),
        ];
    }
    let header = ui.cursor().min;
    ui.add_space(30.0);
    ui.horizontal(|ui| {
        choice(
            ui,
            &mut view.option_kind,
            &[(OptionKind::Call, "Call"), (OptionKind::Put, "Put")],
        )
    });
    // One row at a time, so Tab moves across the form.
    for (names, texts) in FIELDS.chunks(3).zip(view.option.chunks_mut(3)) {
        ui.columns(3, |columns| {
            for ((column, name), text) in columns.iter_mut().zip(names).zip(texts) {
                let label = column.label(muted(*name).size(12.0));
                column
                    .add(TextEdit::singleline(text).desired_width(f32::INFINITY))
                    .labelled_by(label.id);
            }
        });
    }
    let read = |i: usize| view.option[i].trim().parse::<f64>().unwrap_or(f64::NAN);
    let input = OptionInput {
        spot: read(0),
        strike: read(1),
        days: read(2),
        vol: read(3) / 100.0,
        rate: read(4) / 100.0,
        kind: view.option_kind,
    };
    let value = black_scholes(&input);
    let currency = if indian { "INR" } else { "USD" };
    let shown = value.map_or("—".into(), |value| money(value.price, currency));
    let space = Rect::from_min_size(header, vec2(ui.available_width(), 28.0));
    let after = ui.cursor();
    ui.scope_builder(eframe::egui::UiBuilder::new().max_rect(space), |ui| {
        readout(ui, &shown, theme::ink(), "model value per share");
    });
    ui.advance_cursor_after_rect(Rect::from_min_max(after.min, after.min));

    if let Some(value) = value {
        let implied = match implied_vol(read(5), &input) {
            Some(vol) => pct(vol, 1),
            None if view.option[5].trim().is_empty() => "Enter a price".into(),
            None => "No solution".into(),
        };
        stats(
            ui,
            &[
                (
                    "Delta",
                    num(value.delta, 3),
                    "Change in value for a 1-point move in the stock",
                ),
                (
                    "Gamma",
                    num(value.gamma, 5),
                    "Change in delta for a 1-point move",
                ),
                (
                    "Theta per day",
                    num(value.theta, 2),
                    "Change in value as one calendar day passes",
                ),
                (
                    "Vega per 1%",
                    num(value.vega, 2),
                    "Change in value for one volatility point",
                ),
                (
                    "Chance in the money",
                    pct(value.chance_in_money, 0),
                    "Model probability (risk-neutral), not a real-world forecast",
                ),
                (
                    "Implied volatility",
                    implied,
                    "Volatility that matches the market price",
                ),
            ],
        );
        let levels: Vec<f64> = (0..=60)
            .map(|i| input.spot * (0.8 + f64::from(i) * 0.4 / 60.0))
            .collect();
        let at_expiry = |spot: &f64| {
            let worth = if input.kind == OptionKind::Call {
                spot - input.strike
            } else {
                input.strike - spot
            };
            worth.max(0.0) - value.price
        };
        let today = |spot: &f64| {
            black_scholes(&OptionInput {
                spot: *spot,
                ..input
            })
            .map_or(0.0, |found| found.price - value.price)
        };
        let expiry: Vec<f64> = levels.iter().map(at_expiry).collect();
        let now: Vec<f64> = levels.iter().map(today).collect();
        let chart = Chart {
            labels: levels
                .iter()
                .map(|level| grouped(*level, usize::from(*level < 100.0)))
                .collect(),
            series: vec![
                Series {
                    name: "At expiry",
                    color: theme::BLUE,
                    values: expiry,
                    dashed: false,
                },
                Series {
                    name: "Today",
                    color: theme::ORANGE,
                    values: now,
                    dashed: false,
                },
            ],
            lines: vec![(0.0, "No gain or loss")],
            include_zero: true,
            ..Default::default()
        };
        charts::lines(ui, id, chart_height(ui, 60.0), chart, |value| {
            grouped(value, usize::from(value.abs() < 10.0))
        });
    } else {
        ui.label(muted(
            "Enter a positive spot, strike, days left and volatility, plus a rate.",
        ));
    }
    note(
        ui,
        "European Black-Scholes without dividends, buying one share’s option at the model value. Volatility starts from 20-session history, not the options market. Check the rate.",
    );
}
