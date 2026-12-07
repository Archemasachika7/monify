//! NEWS (recent headlines for one stock) and ASK (the side bot that explains the chart and news).
//! Both are off until the server owner sets keys. Neither ever gives advice.
use crate::store::{Load, Store};
use crate::theme;
use crate::widgets::{empty, muted, note};
use eframe::egui::{self, Id, Key, RichText, ScrollArea, TextEdit, Ui};

const NEWS_OFF: &str = "News is off on this server. The owner can turn it on with a news service key (see .env.example).";
const ASK_OFF: &str = "The AI helper is off on this server. The owner can turn it on with an OpenAI-compatible API key (see .env.example).";

/// "2026-12-04T10:30:00.000Z" → "4 Dec 2026, 10:30 UTC". Kept simple: no time-zone database here.
fn when(at: &str) -> String {
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    let (Some(year), Some(month), Some(day), Some(time)) =
        (at.get(0..4), at.get(5..7), at.get(8..10), at.get(11..16))
    else {
        return at.to_string();
    };
    let month = month
        .parse::<usize>()
        .ok()
        .and_then(|m| MONTHS.get(m.wrapping_sub(1)))
        .copied()
        .unwrap_or("?");
    format!("{} {month} {year}, {time} UTC", day.trim_start_matches('0'))
}

pub fn news(ui: &mut Ui, symbol: &str, store: &mut Store) {
    if store.news_off {
        return empty(ui, NEWS_OFF, false);
    }
    let reply = match store.news(symbol) {
        Load::Loading => return empty(ui, &format!("Loading headlines for {symbol}…"), true),
        Load::Failed(_) if store.news_off => return empty(ui, NEWS_OFF, false),
        Load::Failed(message) => return empty(ui, &message, false),
        Load::Ready(reply) => reply,
    };
    ScrollArea::vertical()
        .auto_shrink([false, false])
        .show(ui, |ui| {
            if reply.items.is_empty() {
                let text = reply
                    .note
                    .clone()
                    .unwrap_or_else(|| format!("No recent headlines for {symbol}."));
                ui.label(muted(text));
            }
            for item in &reply.items {
                ui.add_space(4.0);
                ui.hyperlink_to(
                    RichText::new(&item.title).color(theme::ink()).strong(),
                    &item.url,
                )
                .on_hover_text(&item.url);
                ui.label(muted(format!("{} · {}", item.source, when(&item.at))).size(12.0));
                ui.separator();
            }
            let provider = if reply.provider == "finnhub" {
                "Finnhub"
            } else {
                "Marketaux"
            };
            note(
                ui,
                &format!("Headlines come from {provider} and outside publishers. They are reports, not checked facts, and not advice."),
            );
        });
}

pub fn ask(ui: &mut Ui, id: Id, symbol: &str, store: &mut Store) {
    if store.ask_off {
        return empty(ui, ASK_OFF, false);
    }
    if store.user.is_none() {
        return empty(ui, "Log in to ask the AI helper.", false);
    }
    let draft_id = id.with(("ask draft", symbol));
    let mut draft: String = ui.data_mut(|data| data.get_temp(draft_id).unwrap_or_default());
    let form_height = 40.0;
    let asking = store.asking;
    ScrollArea::vertical()
        .auto_shrink([false, false])
        .max_height((ui.available_height() - form_height).max(40.0))
        .stick_to_bottom(true)
        .show(ui, |ui| {
            let turns = store.asks.get(symbol).map_or(&[][..], Vec::as_slice);
            if turns.is_empty() {
                note(
                    ui,
                    &format!("Ask about {symbol}: what moved it, what a headline means, or what a term like ATR is. The helper only sees public prices and headlines, never your account. It will not tell you what to buy or sell."),
                );
            }
            for turn in turns {
                ui.add_space(6.0);
                ui.with_layout(egui::Layout::right_to_left(egui::Align::TOP), |ui| {
                    egui::Frame::new()
                        .fill(theme::line())
                        .corner_radius(4.0)
                        .inner_margin(egui::Margin::symmetric(10, 4))
                        .show(ui, |ui| {
                            ui.set_max_width(ui.available_width() * 0.85);
                            ui.label(RichText::new(&turn.question).color(theme::ink()));
                        });
                });
                match &turn.reply {
                    None => {
                        ui.label(muted("Thinking…"));
                    }
                    Some(Ok(reply)) => {
                        ui.label(RichText::new(&reply.answer).color(theme::ink()));
                        note(ui, &reply.footer);
                    }
                    Some(Err(message)) => note(ui, message),
                }
            }
        });
    ui.horizontal(|ui| {
        let width = (ui.available_width() - 64.0).max(80.0);
        let field = ui.add_enabled(
            !asking,
            TextEdit::singleline(&mut draft)
                .desired_width(width)
                .char_limit(2000)
                .hint_text(format!("Ask about {symbol}")),
        );
        let entered = field.lost_focus() && ui.input(|input| input.key_pressed(Key::Enter));
        let clicked = ui
            .add_enabled(
                !asking && !draft.trim().is_empty(),
                egui::Button::new(RichText::new("Ask").color(theme::bg()).strong())
                    .fill(theme::ink()),
            )
            .clicked();
        if (entered || clicked) && !draft.trim().is_empty() {
            store.ask(symbol, std::mem::take(&mut draft));
            field.request_focus();
        }
    });
    ui.data_mut(|data| data.insert_temp(draft_id, draft));
}

#[cfg(test)]
mod tests {
    use super::when;

    #[test]
    fn headline_times_read_plainly() {
        assert_eq!(when("2026-12-04T10:30:00.000Z"), "4 Dec 2026, 10:30 UTC");
        assert_eq!(when("bad"), "bad");
    }
}
