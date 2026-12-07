//! The index ticker: a thin strip under the Desk's top bar that scrolls index names, last values
//! and day change, the way an exchange's ticker board does. It loops by drawing the row again
//! behind itself, pauses while the pointer is over it or it has keyboard focus, and stands still
//! when animations are turned off. A value that changes flashes softly green or red.
//!
//! The quotes are delayed index prices for practice with virtual money, not advice. The strip says
//! when they are not updating or when a market is outside its trading hours.
use crate::api::IndexItem;
use crate::theme;
use crate::widgets::grouped;
use eframe::egui::{
    Color32, CornerRadius, FontId, Galley, Rect, Role, Sense, Stroke, StrokeKind, Ui, WidgetInfo,
    pos2, vec2,
};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Points per second. Slow enough to read a name and its number before it leaves.
const SPEED: f32 = 36.0;
/// How long a changed value stays lit, in seconds.
const FLASH: f64 = 1.2;
const HEIGHT: f32 = 22.0;
const GAP: f32 = 28.0;

#[derive(Default)]
pub struct Ticker {
    /// How far the row has moved left, from 0 up to the width of one row.
    offset: f32,
    /// The clock time of the last drawn frame.
    drawn_at: Option<f64>,
    /// Each index's last price, to notice a change.
    last: HashMap<String, f64>,
    /// When each index's value last changed, and whether it went up.
    flashes: HashMap<String, (f64, bool)>,
}

/// One index laid out for drawing.
struct Cell {
    symbol: String,
    name: Arc<Galley>,
    value: Arc<Galley>,
    change: Option<Arc<Galley>>,
    tag: Option<Arc<Galley>>,
    width: f32,
}

impl Ticker {
    /// Draws the strip. `connected` is false when the last refresh failed and older prices are shown.
    /// Returns the index that was clicked, if any.
    pub fn show(
        &mut self,
        ui: &mut Ui,
        items: &[IndexItem],
        connected: Option<bool>,
    ) -> Option<String> {
        let now = ui.input(|input| input.time);
        let clock = unix_now();
        self.notice_changes(items, now);

        let (rect, response) =
            ui.allocate_exact_size(vec2(ui.available_width(), HEIGHT), Sense::click());
        let painter = ui.painter_at(rect);
        let small = FontId::proportional(12.0);
        let tiny = FontId::proportional(10.0);

        // The fixed part on the left says what the numbers are and how fresh they are.
        let closed: Vec<bool> = items
            .iter()
            .map(|item| !trading_hours(&item.symbol, clock))
            .collect();
        let shown = items.iter().filter(|item| item.quote.is_some()).count();
        let all_closed = shown > 0
            && items
                .iter()
                .zip(&closed)
                .all(|(item, closed)| item.quote.is_none() || *closed);
        let narrow = rect.width() < 600.0;
        let status = match (connected == Some(false), all_closed, narrow) {
            (true, _, false) => "Not updating, last prices shown",
            (true, _, true) => "Not updating",
            (false, true, false) => "Markets closed, last close shown",
            (false, true, true) => "Closed",
            (false, false, false) => "Delayed quotes",
            (false, false, true) => "Delayed",
        };
        let title = painter.layout_no_wrap("Markets".into(), theme::bold(12.0), theme::ink());
        let note = painter.layout_no_wrap(status.into(), small.clone(), theme::muted());
        let middle = rect.center().y;
        let mut x = rect.left() + 4.0;
        painter.galley(
            pos2(x, middle - title.size().y / 2.0),
            title.clone(),
            theme::ink(),
        );
        x += title.size().x + 8.0;
        painter.galley(
            pos2(x, middle - note.size().y / 2.0),
            note.clone(),
            theme::muted(),
        );
        x += note.size().x + 10.0;
        painter.vline(
            x,
            rect.y_range().shrink(3.0),
            Stroke::new(1.0, theme::line()),
        );
        let lane = Rect::from_min_max(pos2(x + 1.0, rect.top()), rect.max);

        // Lay out each index once per frame: name, value, change and, outside trading hours, "Closed".
        let cells: Vec<Cell> = items
            .iter()
            .zip(&closed)
            .map(|(item, closed)| {
                let name =
                    painter.layout_no_wrap(item.label.clone(), small.clone(), theme::muted());
                let (value, change, tag) = match &item.quote {
                    Some(quote) => {
                        let value = painter.layout_no_wrap(
                            grouped(quote.price, 2),
                            theme::bold(12.0),
                            theme::ink(),
                        );
                        let (text, color) = signed(quote.change_pct);
                        let change = painter.layout_no_wrap(text, small.clone(), color);
                        let tag = closed.then(|| {
                            painter.layout_no_wrap("CLOSED".into(), tiny.clone(), theme::muted())
                        });
                        (value, Some(change), tag)
                    }
                    None => (
                        painter.layout_no_wrap("Unavailable".into(), small.clone(), theme::muted()),
                        None,
                        None,
                    ),
                };
                let mut width = name.size().x + 6.0 + value.size().x;
                if let Some(change) = &change {
                    width += 6.0 + change.size().x;
                }
                if let Some(tag) = &tag {
                    width += 8.0 + tag.size().x + 6.0;
                }
                Cell {
                    symbol: item.symbol.clone(),
                    name,
                    value,
                    change,
                    tag,
                    width: width + GAP,
                }
            })
            .collect();
        let row: f32 = cells.iter().map(|cell| cell.width).sum();

        // Like a board, the strip always runs, repeating the row to fill the lane, unless animations
        // are off or someone is pointing at it or has it focused.
        let still = ui.style().animation_time <= 0.0;
        let paused = response.hovered() || response.has_focus();
        let moving = !still && row > 0.0;
        let step = self.drawn_at.map_or(0.0, |at| (now - at).clamp(0.0, 0.1)) as f32;
        self.drawn_at = Some(now);
        if !moving {
            self.offset = 0.0;
        } else if !paused {
            self.offset = (self.offset + SPEED * step) % row;
        }

        let lane_painter = painter.with_clip_rect(lane);
        let pointer = response.interact_pointer_pos();
        let mut picked = None;
        let mut start = lane.left() + 8.0 - self.offset;
        let mut lit = false;
        while start < lane.right() {
            let mut at = start;
            for cell in &cells {
                if at + cell.width >= lane.left() && at <= lane.right() {
                    lit |= self.draw_cell(&lane_painter, cell, at, middle, now);
                    let hit = Rect::from_min_max(
                        pos2(at, rect.top()),
                        pos2(at + cell.width, rect.bottom()),
                    );
                    if response.clicked() && pointer.is_some_and(|pointer| hit.contains(pointer)) {
                        picked = Some(cell.symbol.clone());
                    }
                }
                at += cell.width;
            }
            if !moving || row <= 0.0 {
                break;
            }
            start += row;
        }

        let spoken = items
            .iter()
            .map(|item| match &item.quote {
                Some(quote) => format!(
                    "{} {} {}",
                    item.label,
                    grouped(quote.price, 2),
                    signed(quote.change_pct).0
                ),
                None => format!("{} unavailable", item.label),
            })
            .collect::<Vec<_>>()
            .join(", ");
        response.widget_info(|| {
            WidgetInfo::labeled(Role::Label, true, format!("Markets, {status}: {spoken}"))
        });
        if response.has_focus() {
            painter.rect_stroke(
                rect.shrink(1.0),
                2.0,
                Stroke::new(1.0, theme::FOCUS),
                StrokeKind::Inside,
            );
        }
        if lit {
            ui.ctx().request_repaint();
        } else if moving && !paused {
            // About 30 frames a second is smooth at this speed and kinder to a phone's battery.
            ui.ctx().request_repaint_after(Duration::from_millis(33));
        }
        let _ = response
            .on_hover_text("Click an index to open it. Delayed prices for practice, not advice.");
        picked
    }

    /// Draws one index starting at `x`. Returns true while its value is still flashing.
    fn draw_cell(
        &self,
        painter: &eframe::egui::Painter,
        cell: &Cell,
        x: f32,
        middle: f32,
        now: f64,
    ) -> bool {
        let top = |galley: &Arc<Galley>| middle - galley.size().y / 2.0;
        let mut at = x;
        painter.galley(pos2(at, top(&cell.name)), cell.name.clone(), theme::muted());
        at += cell.name.size().x + 6.0;
        let mut lit = false;
        if let Some((since, up)) = self.flashes.get(&cell.symbol) {
            let left = 1.0 - ((now - since) / FLASH).clamp(0.0, 1.0) as f32;
            if left > 0.0 {
                lit = true;
                let color = if *up { theme::UP } else { theme::DOWN };
                let back = Rect::from_center_size(
                    pos2(at + cell.value.size().x / 2.0, middle),
                    cell.value.size() + vec2(6.0, 2.0),
                );
                painter.rect_filled(
                    back,
                    CornerRadius::same(2),
                    color.gamma_multiply(0.35 * left),
                );
            }
        }
        painter.galley(pos2(at, top(&cell.value)), cell.value.clone(), theme::ink());
        at += cell.value.size().x + 6.0;
        if let Some(change) = &cell.change {
            painter.galley(pos2(at, top(change)), change.clone(), Color32::PLACEHOLDER);
            at += change.size().x;
        }
        if let Some(tag) = &cell.tag {
            at += 8.0;
            let frame =
                Rect::from_min_size(pos2(at - 3.0, middle - 7.0), vec2(tag.size().x + 6.0, 14.0));
            painter.rect_stroke(
                frame,
                2.0,
                Stroke::new(1.0, theme::line()),
                StrokeKind::Inside,
            );
            painter.galley(pos2(at, top(tag)), tag.clone(), theme::muted());
        }
        lit
    }

    /// Starts a flash for every index whose price differs from the last one seen.
    fn notice_changes(&mut self, items: &[IndexItem], now: f64) {
        for item in items {
            let Some(quote) = &item.quote else { continue };
            if let Some(before) = self.last.insert(item.symbol.clone(), quote.price)
                && before != quote.price
            {
                self.flashes
                    .insert(item.symbol.clone(), (now, quote.price > before));
            }
        }
        self.flashes.retain(|_, (since, _)| now - *since < FLASH);
    }
}

/// The day change as "+0.42%" or "−0.42%", coloured only by its direction.
fn signed(percent: f64) -> (String, Color32) {
    let text = format!("{:.2}", percent.abs());
    if text == "0.00" {
        ("0.00%".into(), theme::muted())
    } else if percent > 0.0 {
        (format!("+{text}%"), theme::UP)
    } else {
        (format!("−{text}%"), theme::DOWN)
    }
}

fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_secs() as i64)
}

/// Whether `unix` (seconds) falls inside the index's regular weekday session. Holidays are not
/// known here, so inside these hours the strip says only that quotes are delayed.
fn trading_hours(symbol: &str, unix: i64) -> bool {
    // Currency pairs such as USD/INR (INR=X) trade around the clock from Monday to Friday (UTC).
    if symbol.ends_with("=X") {
        return (1..=5).contains(&(unix.div_euclid(86_400) + 4).rem_euclid(7));
    }
    let us = matches!(symbol, "^GSPC" | "^IXIC" | "^DJI");
    // India keeps one offset all year. New York moves an hour for daylight saving.
    let offset = if us {
        if us_daylight(unix) {
            -4 * 3600
        } else {
            -5 * 3600
        }
    } else {
        5 * 3600 + 1800
    };
    let local = unix + offset;
    let days = local.div_euclid(86_400);
    let minute = local.rem_euclid(86_400) / 60;
    // 1970-01-01 was a Thursday; 0 here is Sunday.
    let weekday = (days + 4).rem_euclid(7);
    let (open, close) = if us {
        (9 * 60 + 30, 16 * 60)
    } else {
        (9 * 60 + 15, 15 * 60 + 30)
    };
    (1..=5).contains(&weekday) && (open..close).contains(&minute)
}

/// US daylight saving: from 2 a.m. on March's second Sunday to 2 a.m. on November's first Sunday.
fn us_daylight(unix: i64) -> bool {
    let year = civil(unix.div_euclid(86_400)).0;
    let sunday = |month: u32, nth: i64| {
        let first = days_from_civil(year, month, 1);
        let to_sunday = (7 - (first + 4).rem_euclid(7)) % 7;
        first + to_sunday + 7 * (nth - 1)
    };
    let start = sunday(3, 2) * 86_400 + 7 * 3600; // 2 a.m. EST in UTC
    let end = sunday(11, 1) * 86_400 + 6 * 3600; // 2 a.m. EDT in UTC
    (start..end).contains(&unix)
}

/// Days since 1970-01-01 for a calendar date (Howard Hinnant's method).
fn days_from_civil(year: i64, month: u32, day: u32) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let m = i64::from(month);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + i64::from(day) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// The calendar year and month for days since 1970-01-01.
fn civil(days: i64) -> (i64, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let year = yoe + era * 400 + i64::from(month <= 2);
    (year, month)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calendar_round_trips() {
        let day = days_from_civil(2026, 12, 4);
        assert_eq!(civil(day), (2026, 12));
        assert_eq!((day + 4).rem_euclid(7), 5, "4 December 2026 is a Friday");
    }

    #[test]
    fn sessions_follow_local_hours() {
        // Friday 4 December 2026, 10:00 IST = 04:30 UTC: NSE open, New York closed.
        let morning_india = days_from_civil(2026, 12, 4) * 86_400 + 4 * 3600 + 1800;
        assert!(trading_hours("^NSEI", morning_india));
        assert!(!trading_hours("^GSPC", morning_india));
        // The same day at 15:00 UTC = 10:00 in New York (winter time): New York open, NSE closed.
        let morning_us = days_from_civil(2026, 12, 4) * 86_400 + 15 * 3600;
        assert!(trading_hours("^GSPC", morning_us));
        assert!(!trading_hours("^NSEI", morning_us));
        // Saturday: everything closed.
        let saturday = days_from_civil(2026, 12, 5) * 86_400 + 6 * 3600;
        assert!(!trading_hours("^NSEI", saturday));
        // USD/INR stays open on a weekday evening, after NSE has closed, and closes on Saturday.
        let evening = days_from_civil(2026, 12, 4) * 86_400 + 14 * 3600;
        assert!(trading_hours("INR=X", evening));
        assert!(!trading_hours("^NSEI", evening));
        assert!(!trading_hours("INR=X", saturday));
    }

    #[test]
    fn daylight_saving_dates() {
        // 2026: 8 March to 1 November.
        assert!(!us_daylight(
            days_from_civil(2026, 3, 8) * 86_400 + 6 * 3600
        ));
        assert!(us_daylight(days_from_civil(2026, 3, 8) * 86_400 + 8 * 3600));
        assert!(us_daylight(days_from_civil(2026, 7, 1) * 86_400));
        assert!(!us_daylight(
            days_from_civil(2026, 11, 1) * 86_400 + 7 * 3600
        ));
    }
}
