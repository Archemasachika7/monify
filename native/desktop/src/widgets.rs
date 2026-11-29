//! Small pieces shared by the screens, and helpers that keep slow work out of drawing.
use crate::theme;
use eframe::egui::{Color32, Context, RichText, Ui};
use std::sync::mpsc::{Receiver, TryRecvError, channel};
use std::thread;
use std::time::Instant;

/// Saves a result until its key changes.
pub struct Memo<T>(Option<(String, T)>);

impl<T> Default for Memo<T> {
    fn default() -> Self {
        Self(None)
    }
}

impl<T> Memo<T> {
    pub fn get(&mut self, key: &str, make: impl FnOnce() -> T) -> &T {
        if self.0.as_ref().is_none_or(|(saved, _)| saved != key) {
            self.0 = None;
        }
        &self.0.get_or_insert_with(|| (key.to_string(), make())).1
    }
}

/// Like `Memo`, but works on another thread. It never shows the result for an earlier key.
pub struct Background<T> {
    key: String,
    waiting: Option<Receiver<(T, f64)>>,
    done: Option<(T, f64)>,
}

impl<T> Default for Background<T> {
    fn default() -> Self {
        Self {
            key: String::new(),
            waiting: None,
            done: None,
        }
    }
}

impl<T: Send + 'static> Background<T> {
    /// Returns the result and how many milliseconds it took, or nothing while it is being worked out.
    pub fn get(
        &mut self,
        ctx: &Context,
        key: &str,
        make: impl FnOnce() -> T + Send + 'static,
    ) -> Option<&(T, f64)> {
        if self.key != key {
            let (send, waiting) = channel();
            let ctx = ctx.clone();
            *self = Self {
                key: key.to_string(),
                waiting: Some(waiting),
                done: None,
            };
            thread::spawn(move || {
                let start = Instant::now();
                let value = make();
                // Nobody is waiting if the user has already chosen something else.
                let _ = send.send((value, start.elapsed().as_secs_f64() * 1e3));
                ctx.request_repaint();
            });
        }
        if let Some(waiting) = &self.waiting {
            match waiting.try_recv() {
                Ok(done) => {
                    self.done = Some(done);
                    self.waiting = None;
                }
                Err(TryRecvError::Disconnected) => self.waiting = None,
                Err(TryRecvError::Empty) => {}
            }
        }
        self.done.as_ref()
    }
}

fn minus(text: String) -> String {
    let is_zero = text.bytes().all(|b| !b.is_ascii_digit() || b == b'0');
    match text.strip_prefix('-') {
        Some(rest) if is_zero => rest.to_string(),
        Some(rest) => format!("−{rest}"),
        None => text,
    }
}

pub fn num(value: f64, digits: usize) -> String {
    minus(format!("{value:.digits$}"))
}

pub fn pct(value: f64, digits: usize) -> String {
    format!("{}%", num(value * 100.0, digits))
}

/// Groups digits the Indian way, such as 12,34,567.89.
pub fn grouped(value: f64, digits: usize) -> String {
    let text = num(value, digits);
    let (sign, rest) = text
        .strip_prefix('−')
        .map_or(("", text.as_str()), |rest| ("−", rest));
    let (whole, part) = rest
        .split_once('.')
        .map_or((rest, String::new()), |(whole, part)| {
            (whole, format!(".{part}"))
        });
    let mut out = String::new();
    for (i, digit) in whole.chars().enumerate() {
        let left = whole.len() - i;
        if i > 0 && (left == 3 || (left > 3 && left % 2 == 1)) {
            out.push(',');
        }
        out.push(digit);
    }
    format!("{sign}{out}{part}")
}

pub fn money(value: f64, currency: &str) -> String {
    let sign = match currency {
        "INR" => "₹",
        "USD" => "$",
        _ => "",
    };
    let text = grouped(value, 2);
    text.strip_prefix('−')
        .map_or_else(|| format!("{sign}{text}"), |rest| format!("−{sign}{rest}"))
}

pub fn direction(value: f64) -> Color32 {
    if value > 0.0 {
        theme::UP
    } else if value < 0.0 {
        theme::DOWN
    } else {
        theme::MUTED
    }
}

/// A change in percent. The sign means it does not rely on colour alone.
pub fn change(ui: &mut Ui, percent: f64) {
    let text = num(percent, 2);
    let sign = if percent > 0.0 && text != "0.00" {
        "+"
    } else {
        ""
    };
    ui.colored_label(direction(percent), format!("{sign}{text}%"));
}

pub fn muted(text: impl Into<String>) -> RichText {
    RichText::new(text).color(theme::MUTED)
}

/// The main result in a panel, followed by what it means.
pub fn readout(ui: &mut Ui, value: &str, color: Color32, about: &str) {
    ui.horizontal_wrapped(|ui| {
        ui.label(RichText::new(value).font(theme::bold(18.0)).color(color));
        ui.label(muted(about));
    });
}

pub fn note(ui: &mut Ui, text: &str) {
    ui.label(muted(text).size(12.0));
}

/// A short message in place of a panel.
pub fn empty(ui: &mut Ui, text: &str, loading: bool) {
    ui.add_space(ui.available_height() * 0.35);
    ui.vertical_centered(|ui| {
        if loading {
            ui.spinner();
        }
        ui.label(muted(text));
    });
}

/// Buttons where one option is always chosen.
pub fn choice<T: PartialEq + Copy>(ui: &mut Ui, value: &mut T, options: &[(T, &str)]) {
    for (option, label) in options {
        ui.selectable_value(value, *option, *label);
    }
}

/// Labelled results. The third value explains the result when you point at it.
pub fn stats(ui: &mut Ui, items: &[(&str, String, &str)]) {
    let columns = ((ui.available_width() / 150.0) as usize).clamp(2, items.len().max(2));
    for row in items.chunks(columns) {
        ui.columns(columns, |cells| {
            for (cell, (label, value, about)) in cells.iter_mut().zip(row) {
                let shown = cell
                    .vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 0.0;
                        ui.label(muted(*label).size(12.0));
                        ui.label(RichText::new(value).font(theme::bold(14.0)));
                    })
                    .response;
                if !about.is_empty() {
                    shown.on_hover_text(*about);
                }
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_are_easy_to_read() {
        assert_eq!(grouped(1234567.891, 2), "12,34,567.89");
        assert_eq!(grouped(-100000.0, 0), "−1,00,000");
        assert_eq!(grouped(999.0, 0), "999");
        assert_eq!(grouped(1000.0, 0), "1,000");
        assert_eq!(num(-0.001, 2), "0.00");
        assert_eq!(pct(-0.1234, 1), "−12.3%");
        assert_eq!(money(-1234.5, "INR"), "−₹1,234.50");
    }
}
