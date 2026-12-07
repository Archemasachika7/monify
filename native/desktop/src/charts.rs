//! The charts used by the panels.
use crate::store::Loaded;
use crate::theme;
use crate::widgets::{grouped, pct};
use eframe::egui::{Align2, Color32, Id, RichText, Stroke, Ui, Vec2b};
use egui_plot::{
    Bar as PlotBar, BarChart, BoxElem, BoxPlot, BoxSpread, FilledArea, GridInput, GridMark, HLine,
    HoverPosition, Line, LineStyle, Plot, PlotPoint, PlotPoints, Points, Text,
};
use monify_engine::forecast::Forecast;
use monify_engine::risk::Bin;
use monify_engine::structure::{GapState, Structure};
use std::sync::Arc;

enum Mark {
    Label {
        at: [f64; 2],
        text: &'static str,
        above: bool,
    },
    Segment {
        name: &'static str,
        points: [[f64; 2]; 2],
        color: Color32,
        dashed: bool,
    },
}

/// Marks from `first` on: the latest ten swing labels, the latest four breaks (a dotted line from the broken
/// swing to the close that broke it), and dashed edges for at most six gaps not yet filled. Past only.
fn structure_marks(found: &Structure, len: usize, first: usize) -> Vec<Mark> {
    let mut out = Vec::new();
    let swings: Vec<_> = found
        .swings
        .iter()
        .filter(|s| s.index >= first && !s.label.is_empty())
        .collect();
    let recent: Vec<_> = found.breaks.iter().filter(|b| b.index >= first).collect();
    for item in recent.iter().rev().take(4) {
        let points = [
            [item.from as f64, item.level],
            [item.index as f64, item.level],
        ];
        out.push(Mark::Segment {
            name: "Breaks",
            points,
            color: theme::BLUE,
            dashed: false,
        });
        let text = if item.choch { "CHoCH" } else { "BOS" };
        // Halfway along the dotted line, where it is least likely to sit on a swing label.
        out.push(Mark::Label {
            at: [(item.from + item.index) as f64 / 2.0, item.level],
            text,
            above: item.up,
        });
    }
    for swing in swings.iter().rev().take(10) {
        out.push(Mark::Label {
            at: [swing.index as f64, swing.price],
            text: swing.label,
            above: swing.high,
        });
    }
    let open: Vec<_> = found
        .gaps
        .iter()
        .filter(|g| g.index >= first && g.state != GapState::Filled)
        .collect();
    for gap in open.iter().rev().take(6) {
        let (from, to) = ((gap.index - 2) as f64, len.saturating_sub(1) as f64);
        for edge in [gap.top, gap.bottom] {
            out.push(Mark::Segment {
                name: "Open gaps",
                points: [[from, edge], [to, edge]],
                color: theme::WARN,
                dashed: true,
            });
        }
    }
    out
}

/// Drops labels that would print over one kept earlier: breaks first, then the newest swings. `gap_x` is
/// a label's width in bars and `room_y` its height in price, both at the chart's current size.
fn spread_labels(marks: Vec<Mark>, gap_x: f64, room_y: f64) -> Vec<Mark> {
    let mut kept: Vec<[f64; 2]> = Vec::new();
    marks
        .into_iter()
        .filter(|mark| {
            let Mark::Label { at, above, .. } = mark else {
                return true;
            };
            let centre = [
                at[0],
                at[1] + if *above { room_y / 2.0 } else { -room_y / 2.0 },
            ];
            let clear = kept
                .iter()
                .all(|k| (k[0] - centre[0]).abs() >= gap_x || (k[1] - centre[1]).abs() >= room_y);
            if clear {
                kept.push(centre);
            }
            clear
        })
        .collect()
}

pub struct Series<'a> {
    pub name: &'a str,
    pub color: Color32,
    pub values: Vec<f64>,
    pub dashed: bool,
}

/// A shaded range. `strength` is from 0 to 1.
pub struct Band<'a> {
    pub name: &'a str,
    pub low: Vec<f64>,
    pub high: Vec<f64>,
    pub strength: f32,
}

#[derive(Default)]
pub struct Chart<'a> {
    pub labels: Vec<String>,
    pub series: Vec<Series<'a>>,
    pub bands: Vec<Band<'a>>,
    /// Dots for single points, with their name.
    pub marks: Option<(&'a str, Vec<[f64; 2]>)>,
    pub lines: Vec<(f64, &'a str)>,
    pub include_zero: bool,
}

pub fn legend(ui: &mut Ui, items: &[(&str, Color32)]) {
    ui.horizontal_wrapped(|ui| {
        for (name, color) in items {
            ui.spacing_mut().item_spacing.x = 5.0;
            // Drawn, not typed: Android's Roboto font has no "■" character.
            let (rect, _) = ui
                .allocate_exact_size(eframe::egui::vec2(10.0, 10.0), eframe::egui::Sense::hover());
            ui.painter().rect_filled(rect, 2.0, *color);
            ui.label(crate::widgets::muted(*name).size(12.0));
            ui.add_space(8.0);
        }
    });
}

fn points(values: &[f64]) -> PlotPoints<'static> {
    values
        .iter()
        .enumerate()
        .map(|(i, value)| [i as f64, *value])
        .collect()
}

/// The label for a position on the chart. Positions between two points have no label.
fn label_at(labels: &[String], position: f64) -> Option<&str> {
    let nearest = position.round();
    let close = (position - nearest).abs() < 0.01 && nearest >= 0.0;
    labels
        .get(close.then_some(nearest as usize)?)
        .map(String::as_str)
}

/// Evenly spaced values in steps of 1, 2 or 5 (or those times a power of ten).
/// The library's own steps are ten times apart, so a short chart can have no labels.
fn marks(input: GridInput) -> Vec<GridMark> {
    let (low, high) = input.bounds;
    let smallest = input.base_step_size * 3.5;
    let usable = smallest.is_finite() && smallest > 0.0 && low.is_finite() && high.is_finite();
    if !usable || (high - low) / smallest > 200.0 {
        return Vec::new();
    }
    let power = 10f64.powf(smallest.log10().floor());
    let step_size = [1.0, 2.0, 5.0, 10.0]
        .map(|size| size * power)
        .into_iter()
        .find(|step| *step >= smallest)
        .unwrap_or(10.0 * power);
    ((low / step_size).ceil() as i64..=(high / step_size).floor() as i64)
        .map(|i| GridMark {
            value: i as f64 * step_size,
            step_size,
        })
        .collect()
}

fn base<'a>(id: Id, height: f32) -> Plot<'a> {
    Plot::new(id)
        .height(height)
        .show_background(false)
        .grid_color(theme::line())
        .y_grid_spacer(marks)
        .allow_scroll(false)
        .allow_boxed_zoom(false)
}

pub fn lines(ui: &mut Ui, id: Id, height: f32, chart: Chart<'_>, format: fn(f64) -> String) {
    let mut names: Vec<(&str, Color32)> = chart
        .series
        .iter()
        .map(|series| (series.name, series.color))
        .collect();
    names.extend(
        chart
            .bands
            .iter()
            .map(|band| (band.name, theme::BLUE.gamma_multiply(0.35 + band.strength))),
    );
    names.extend(chart.marks.iter().map(|(name, _)| (*name, theme::DOWN)));
    legend(ui, &names);

    let labels = Arc::new(chart.labels);
    let (axis_labels, hover_labels) = (labels.clone(), labels);
    let mut plot = base(id, (height - 28.0).max(90.0))
        .allow_drag(false)
        .allow_zoom(false)
        .x_axis_formatter(move |mark: GridMark, _| {
            label_at(&axis_labels, mark.value).unwrap_or("").to_string()
        })
        .y_axis_formatter(move |mark: GridMark, _| format(mark.value))
        .label_formatter(move |position: &HoverPosition<'_>| match position {
            HoverPosition::NearDataPoint {
                plot_name,
                position,
                ..
            } => {
                let when = label_at(&hover_labels, position.x).unwrap_or("");
                Some(format!("{plot_name}\n{when}\n{}", format(position.y)))
            }
            HoverPosition::Elsewhere { .. } => None,
        });
    if chart.include_zero {
        plot = plot.include_y(0.0);
    }
    let Chart {
        series,
        bands,
        marks,
        lines,
        ..
    } = chart;
    // The chart keeps its own copy of each name, so these can be used after this function ends.
    let series: Vec<_> = series
        .into_iter()
        .map(|s| (s.name.to_string(), s.color, s.values, s.dashed))
        .collect();
    let bands: Vec<_> = bands
        .into_iter()
        .map(|b| (b.name.to_string(), b.low, b.high, b.strength))
        .collect();
    let marks = marks.map(|(name, values)| (name.to_string(), values));
    let lines: Vec<_> = lines
        .into_iter()
        .map(|(value, name)| (value, name.to_string()))
        .collect();
    plot.show(ui, move |plot| {
        for (name, low, high, strength) in bands {
            let xs: Vec<f64> = (0..low.len()).map(|i| i as f64).collect();
            let area = FilledArea::new(name, &xs, &low, &high);
            plot.add(
                area.fill_color(theme::BLUE.gamma_multiply(strength))
                    .allow_hover(false),
            );
        }
        for (value, name) in lines {
            let style = LineStyle::dashed_loose();
            plot.hline(
                HLine::new(name, value)
                    .color(theme::muted())
                    .style(style)
                    .allow_hover(false),
            );
        }
        for (name, color, values, dashed) in series {
            let mut line = Line::new(name, points(&values)).color(color).width(2.0);
            if dashed {
                line = line.style(LineStyle::dashed_dense());
            }
            plot.line(line);
        }
        if let Some((name, values)) = marks {
            plot.points(Points::new(name, values).color(theme::DOWN).radius(4.0));
        }
    });
}

pub fn histogram(ui: &mut Ui, id: Id, height: f32, bins: &[Bin]) {
    legend(
        ui,
        &[
            ("Daily returns", theme::BLUE),
            ("Normal curve", theme::ORANGE),
        ],
    );
    let bars: Vec<PlotBar> = bins
        .iter()
        .map(|bin| {
            let middle = (bin.from + bin.to) / 2.0;
            PlotBar::new(middle, bin.count as f64)
                .width((bin.to - bin.from) * 0.9)
                .name(format!("{} to {}", pct(bin.from, 1), pct(bin.to, 1)))
        })
        .collect();
    let curve: PlotPoints<'static> = bins
        .iter()
        .map(|bin| [(bin.from + bin.to) / 2.0, bin.normal])
        .collect();
    base(id, (height - 28.0).max(90.0))
        .allow_drag(false)
        .allow_zoom(false)
        .include_y(0.0)
        .x_axis_formatter(|mark: GridMark, _| pct(mark.value, 1))
        .y_axis_formatter(|mark: GridMark, _| grouped(mark.value, 0))
        .label_formatter(|_: &HoverPosition<'_>| None)
        .show(ui, move |plot| {
            let formatter =
                |bar: &PlotBar, _: &BarChart| format!("{}\n{} days", bar.name, bar.value);
            let chart = BarChart::new("Daily returns", bars).color(theme::BLUE);
            plot.bar_chart(chart.element_formatter(Box::new(formatter)));
            plot.line(
                Line::new("Normal curve", curve)
                    .color(theme::ORANGE)
                    .width(2.0)
                    .allow_hover(false),
            );
        });
}

/// The average closing price for each day that has enough earlier days.
pub fn average(closes: &[f64], days: usize) -> Vec<[f64; 2]> {
    let mut sum = 0.0;
    let mut out = Vec::new();
    for (i, close) in closes.iter().enumerate() {
        sum += close;
        if i >= days {
            sum -= closes[i - days];
        }
        if i + 1 >= days {
            out.push([i as f64, sum / days as f64]);
        }
    }
    out
}

/// Candles above volume. `window` is (range, fit): `fit` shows the last `range` days. After that, the user
/// can drag and zoom. `marks`, when given, adds swing labels, breaks of structure and open gaps.
pub fn candles(
    ui: &mut Ui,
    id: Id,
    height: f32,
    loaded: &Arc<Loaded>,
    averages: &[(&str, Color32, Vec<[f64; 2]>)],
    overlay: (Option<&Structure>, Option<&Forecast>),
    window: (usize, bool),
) {
    let ((marks, forecast), (range, fit)) = (overlay, window);
    let mut names: Vec<(&str, Color32)> = averages
        .iter()
        .map(|(name, color, _)| (*name, *color))
        .collect();
    if marks.is_some() {
        names.push(("Breaks", theme::BLUE));
        names.push(("Open gaps", theme::WARN));
    }
    if forecast.is_some() {
        names.push(("Model guess and range", theme::ink()));
    }
    legend(ui, &names);
    let bars = &loaded.history.bars;
    let first = bars.len().saturating_sub(range);
    let marks = marks.map(|found| structure_marks(found, bars.len(), first));
    let seen = &bars[first..];
    // The forecast starts at the last close and runs one bar per trading day after it.
    let ahead = forecast.map_or(0, |found| found.middle.len());
    let future = |values: &[f64]| -> Vec<[f64; 2]> {
        let last = bars.len() - 1;
        std::iter::once([last as f64, bars[last].close])
            .chain(
                values
                    .iter()
                    .enumerate()
                    .map(|(h, v)| [(last + h + 1) as f64, *v]),
            )
            .collect()
    };
    let lines = forecast.map(|found| {
        [
            future(&found.middle),
            future(&found.low),
            future(&found.high),
        ]
    });
    let low = seen
        .iter()
        .map(|bar| bar.low)
        .chain(forecast.iter().flat_map(|found| found.low.iter().copied()))
        .fold(f64::INFINITY, f64::min);
    let high = seen
        .iter()
        .map(|bar| bar.high)
        .chain(forecast.iter().flat_map(|found| found.high.iter().copied()))
        .fold(0.0, f64::max);
    let x_range = first as f64 - 1.0..=(bars.len() + ahead) as f64 + 1.0;
    let has_volume = bars.iter().any(|bar| bar.volume > 0.0);
    let volume_height = if has_volume { 56.0 } else { 0.0 };
    let price_height = (height - volume_height - 34.0).max(110.0);
    // Swing labels sit just outside the highest high and lowest low, so leave about 16 px of room for them.
    let label_room = if marks.is_some() { 16.0 } else { 0.0 };
    let margin = ((high - low) * 0.06)
        .max(high * 0.001)
        .max((high - low) * label_room / (f64::from(price_height) - 2.0 * label_room).max(40.0));
    // About 40 px wide and 13 px tall per label, measured in bars and in price at this size.
    let bars_per_px =
        (range as f64 + ahead as f64 + 2.0) / f64::from((ui.available_width() - 56.0).max(100.0));
    let price_per_px = (high - low + 2.0 * margin) / f64::from(price_height - 20.0).max(60.0);
    let marks = marks.map(|marks| spread_labels(marks, 40.0 * bars_per_px, 13.0 * price_per_px));
    let link = id.with("link");

    let candles: Vec<BoxElem> = bars
        .iter()
        .enumerate()
        .map(|(i, bar)| {
            let color = if bar.close >= bar.open {
                theme::UP
            } else {
                theme::DOWN
            };
            let (bottom, top) = (bar.open.min(bar.close), bar.open.max(bar.close));
            BoxElem::new(
                i as f64,
                BoxSpread::new(bar.low, bottom, bar.close, top, bar.high),
            )
            .box_width(0.7)
            .whisker_width(0.0)
            .fill(color)
            .stroke(Stroke::new(1.0, color))
        })
        .collect();
    let overlays: Vec<_> = averages
        .iter()
        .map(|(name, color, values)| (name.to_string(), *color, values.clone()))
        .collect();
    let (for_axis, for_hover) = (loaded.clone(), loaded.clone());
    base(id, price_height)
        .link_axis(link, Vec2b::new(true, false))
        .x_axis_formatter(move |mark: GridMark, _| {
            let whole = mark.value >= 0.0 && mark.value.fract().abs() < 0.01;
            let bar = whole
                .then(|| for_axis.history.bars.get(mark.value as usize))
                .flatten();
            bar.map_or_else(String::new, |bar| bar.day.to_string())
        })
        .y_axis_formatter(|mark: GridMark, _| {
            grouped(mark.value, if mark.step_size < 1.0 { 2 } else { 0 })
        })
        .y_axis_min_width(56.0)
        .label_formatter(|_: &HoverPosition<'_>| None)
        .show(ui, move |plot| {
            if fit {
                plot.set_plot_bounds_x(x_range);
                plot.set_plot_bounds_y(low - margin..=high + margin);
            }
            let formatter = move |candle: &BoxElem, _: &BoxPlot| {
                for_hover
                    .history
                    .bars
                    .get(candle.argument as usize)
                    .map_or_else(String::new, |bar| {
                        let [open, high, low, close] =
                            [bar.open, bar.high, bar.low, bar.close].map(|v| grouped(v, 2));
                        format!(
                            "{}\nOpen {open}\nHigh {high}\nLow {low}\nClose {close}",
                            bar.day
                        )
                    })
            };
            plot.box_plot(BoxPlot::new("Price", candles).element_formatter(Box::new(formatter)));
            for (name, color, values) in overlays {
                plot.line(
                    Line::new(name, values)
                        .color(color)
                        .width(1.5)
                        .allow_hover(false),
                );
            }
            if let Some([middle, low, high]) = lines {
                for (name, points, style) in [
                    ("Model range", low, LineStyle::dotted_dense()),
                    ("Model range", high, LineStyle::dotted_dense()),
                    ("Model guess", middle, LineStyle::dashed_dense()),
                ] {
                    let color = if name == "Model guess" {
                        theme::ink()
                    } else {
                        theme::muted()
                    };
                    plot.line(
                        Line::new(name, points)
                            .color(color)
                            .width(1.5)
                            .style(style)
                            .allow_hover(false),
                    );
                }
            }
            for mark in marks.into_iter().flatten() {
                match mark {
                    Mark::Label { at, text, above } => {
                        let anchor = if above {
                            Align2::CENTER_BOTTOM
                        } else {
                            Align2::CENTER_TOP
                        };
                        plot.text(
                            Text::new(
                                "Swings",
                                PlotPoint::new(at[0], at[1]),
                                RichText::new(text).size(10.0),
                            )
                            .color(theme::muted())
                            .anchor(anchor)
                            .allow_hover(false),
                        );
                    }
                    Mark::Segment {
                        name,
                        points,
                        color,
                        dashed,
                    } => {
                        let style = if dashed {
                            LineStyle::dashed_dense()
                        } else {
                            LineStyle::dotted_dense()
                        };
                        plot.line(
                            Line::new(name, points.to_vec())
                                .color(color)
                                .width(1.0)
                                .style(style)
                                .allow_hover(false),
                        );
                    }
                }
            }
        });

    if has_volume {
        let volume: Vec<PlotBar> = bars
            .iter()
            .enumerate()
            .map(|(i, bar)| PlotBar::new(i as f64, bar.volume).width(0.7))
            .collect();
        base(id.with("volume"), volume_height)
            .link_axis(link, Vec2b::new(true, false))
            .show_axes(Vec2b::new(false, true))
            .show_grid(false)
            .include_y(0.0)
            .allow_drag(Vec2b::new(true, false))
            .allow_zoom(Vec2b::new(true, false))
            .y_axis_formatter(|_, _| String::new())
            .y_axis_min_width(56.0)
            .label_formatter(|_: &HoverPosition<'_>| None)
            .show(ui, move |plot| {
                plot.bar_chart(
                    BarChart::new("Volume", volume)
                        .color(theme::muted())
                        .allow_hover(false),
                );
            });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_that_would_overlap_are_dropped() {
        let label = |x: f64, y: f64, text| Mark::Label {
            at: [x, y],
            text,
            above: true,
        };
        let kept = spread_labels(
            vec![
                label(10.0, 100.0, "BOS"),
                label(11.0, 100.5, "HH"),
                label(30.0, 100.0, "HL"),
                label(10.0, 120.0, "LH"),
            ],
            5.0,
            2.0,
        );
        let texts: Vec<_> = kept
            .iter()
            .filter_map(|m| match m {
                Mark::Label { text, .. } => Some(*text),
                _ => None,
            })
            .collect();
        assert_eq!(texts, ["BOS", "HL", "LH"]);
    }
}
