//! Login, demo portfolio and demo orders. All of the money is virtual.
use crate::api::{Account, Order, Ticket};
use crate::store::{Load, Store};
use crate::theme;
use crate::widgets::{
    choice, direction, empty, grouped, main_button, money, muted, note, num, stats,
};
use eframe::egui::{Button, Frame, Grid, Id, Key, Modal, RichText, ScrollArea, TextEdit, Ui};
use monify_engine::commands::resolve_ticker;
use std::mem;

const MOST_SHARES: u32 = 1_000_000;

pub struct AccountView {
    pub(crate) signup: bool,
    name: String,
    email: String,
    password: String,
    pub symbol: String,
    buy: bool,
    limit_order: bool,
    qty: String,
    limit: String,
    problem: String,
    /// An order waiting for the user to confirm it.
    confirm: Option<Ticket>,
    /// When the login note last creased after a failed login.
    crease_at: Option<f64>,
    was_busy: bool,
    /// Where the funds and the demo order card were drawn, for the tour.
    pub funds_rect: Option<eframe::egui::Rect>,
    pub ticket_rect: Option<eframe::egui::Rect>,
}

impl Default for AccountView {
    fn default() -> Self {
        Self {
            signup: false,
            name: String::new(),
            email: String::new(),
            password: String::new(),
            symbol: "RELIANCE.NS".into(),
            buy: true,
            limit_order: false,
            qty: "1".into(),
            limit: String::new(),
            problem: String::new(),
            confirm: None,
            crease_at: None,
            was_busy: false,
            funds_rect: None,
            ticket_rect: None,
        }
    }
}

fn card(ui: &mut Ui, add: impl FnOnce(&mut Ui)) -> eframe::egui::Rect {
    Frame::new()
        .fill(theme::panel())
        .stroke((1.0, theme::line()))
        .corner_radius(6)
        .inner_margin(14)
        .show(ui, |ui| {
            ui.set_min_width(ui.available_width());
            add(ui);
        })
        .response
        .rect
}

fn field(ui: &mut Ui, name: &str, text: &mut String, password: bool) -> bool {
    let label = ui.label(muted(name));
    let edit = TextEdit::singleline(text)
        .password(password)
        .desired_width(260.0);
    let response = ui.add(edit).labelled_by(label.id);
    // On a phone the keyboard covers the lower half, so a field scrolls into view when chosen.
    if response.gained_focus() {
        response.scroll_to_me(Some(eframe::egui::Align::Center));
    }
    response.lost_focus() && ui.input(|input| input.key_pressed(Key::Enter))
}

impl AccountView {
    pub fn show(&mut self, ui: &mut Ui, store: &mut Store) {
        self.funds_rect = None;
        self.ticket_rect = None;
        if store.user.is_none() {
            self.confirm = None;
            if store.checking_login {
                return empty(ui, "Checking your saved login…", true);
            }
            ScrollArea::vertical()
                .id_salt("login")
                .show(ui, |ui| self.log_in(ui, store));
            return;
        }
        ScrollArea::vertical().show(ui, |ui| {
            let account = match &store.account {
                Load::Ready(account) => account.clone(),
                Load::Loading => return empty(ui, "Loading your demo account…", true),
                Load::Failed(message) => {
                    empty(ui, &message.clone(), false);
                    ui.vertical_centered(|ui| {
                        if ui.button("Try again").clicked() {
                            store.refresh_account();
                        }
                    });
                    return;
                }
            };
            if let Some(error) = &store.account_error {
                ui.colored_label(
                    theme::WARN,
                    format!("These numbers may be out of date. {error}"),
                );
            }
            self.funds_rect = Some(ui.scope(|ui| funds(ui, &account)).response.rect);
            self.ticket_rect = Some(card(ui, |ui| self.ticket(ui, store)));
            holdings(ui, &account, self);
            orders(ui, &account, store);
            note(
                ui,
                "Demo trading uses virtual money. This app cannot place real trades.",
            );
        });
        self.confirm(ui, store);
    }

    /// The login card sits on a blank practice note in 3D (see MOTION_STORY.md, "a blank note").
    fn blank_note(&mut self, ui: &mut Ui, store: &Store) {
        use crate::film3d::{self as f, Camera, Face, Note, v3};
        let now = ui.input(|input| input.time);
        // A failed login creases the note.
        if self.was_busy
            && !store.busy
            && store.user.is_none()
            && store.notice.as_ref().is_some_and(|n| n.problem)
        {
            self.crease_at = Some(now);
        }
        self.was_busy = store.busy;
        let height = (ui.available_width() * 0.42).clamp(150.0, 230.0);
        let (rect, _) = ui.allocate_exact_size(
            eframe::egui::vec2(ui.available_width(), height),
            eframe::egui::Sense::hover(),
        );
        let ctx = ui.ctx().clone();
        let tilt = f::pointer_tilt(&ctx, "login-tilt");
        // Turns over between Log in (stone) and Create account (yellow), 260 ms.
        let flip = ctx.animate_value_with_time(
            Id::unique("login-flip"),
            if self.signup { 1.0 } else { 0.0 },
            0.26,
        );
        let (colors, turn) = if flip < 0.5 {
            (f::STONE, flip)
        } else {
            (f::YELLOW, flip - 1.0)
        };
        let mut camera = Camera::new(rect);
        camera.focal = rect.height() * 2.6;
        camera.pos = v3(0.0, 0.0, -6.0);
        let mut note = Note::new(v3(0.0, 0.0, 0.0), colors);
        note.width = 3.4;
        let crease = self.crease_at.map_or(0.0, |at| {
            let t = (now - at) as f32;
            if t < 0.24 {
                (t * 80.0).sin() * 0.035 * (1.0 - t / 0.24)
            } else {
                0.0
            }
        });
        note.yaw = std::f32::consts::PI * turn + tilt.x * 0.1;
        note.pitch = -tilt.y * 0.1;
        note.roll = crease;
        let name = self.name.trim().to_string();
        let face = Face {
            rings: 1.0,
            ring_spin: if store.busy { now as f32 * 2.0 } else { 0.0 },
            words: true,
            issued: (self.signup && !name.is_empty()).then_some((name.as_str(), 1.0)),
            stitches: self.password.chars().count(),
            ..Default::default()
        };
        f::draw_all(ui.painter(), &camera, &[(note, face, 1.0)], theme::bg());
        // Redraw only while something moves: printing, a crease or a turn. (Settling tilt asks for its own frames.)
        if store.busy || self.crease_at.is_some_and(|at| now - at < 0.3) || flip > 0.0 && flip < 1.0
        {
            ctx.request_repaint();
        }
        let line = if store.busy {
            "Printing…"
        } else {
            "What is money? Paper, ink and a promise."
        };
        ui.vertical_centered(|ui| ui.label(muted(line)));
    }

    fn log_in(&mut self, ui: &mut Ui, store: &mut Store) {
        ui.add_space(12.0);
        self.blank_note(ui, store);
        ui.add_space(8.0);
        card(ui, |ui| {
            ui.horizontal(|ui| {
                ui.selectable_value(&mut self.signup, false, "Log in");
                ui.selectable_value(&mut self.signup, true, "Create account");
            });
            ui.label(muted(
                "Use your KellyOS email and password. The Desk works without logging in.",
            ));
            ui.add_space(6.0);
            let mut send = self.signup && field(ui, "Name", &mut self.name, false);
            send |= field(ui, "Email", &mut self.email, false);
            send |= field(ui, "Password", &mut self.password, true);
            ui.add_space(6.0);
            let filled = !self.email.trim().is_empty() && !self.password.is_empty();
            let can_send = filled
                && (!self.signup || (!self.name.trim().is_empty() && self.password.len() >= 8))
                && !store.busy
                && store.connected == Some(true);
            let label = if store.busy {
                "Please wait…"
            } else if self.signup {
                "Create account"
            } else {
                "Log in"
            };
            send |= ui.add_enabled(can_send, main_button(label)).clicked();
            if send && can_send {
                // The password leaves the form as soon as it is sent, and it is never saved.
                store.log_in(
                    self.email.trim().to_string(),
                    mem::take(&mut self.password),
                    self.signup.then(|| self.name.trim().to_owned()),
                );
            }
            ui.add_space(6.0);
            let about = format!(
                "Connects to {}. Your login is kept in {}; your password is never saved. New accounts require a password of at least eight characters.",
                store.server(),
                crate::platform::session::WHERE
            );
            note(ui, &about);
        });
    }

    fn ticket(&mut self, ui: &mut Ui, store: &mut Store) {
        ui.heading("Demo order");
        if let Some(ticket) = store.order_to_retry().cloned() {
            if !store.busy {
                ui.horizontal_wrapped(|ui| {
                    if ui.button("Review order to retry").clicked() {
                        self.confirm = Some(ticket);
                    }
                    if ui.button("Dismiss retry").clicked() {
                        store.dismiss_order_retry();
                    }
                });
            }
            return;
        }
        ui.horizontal_wrapped(|ui| {
            choice(ui, &mut self.buy, &[(true, "Buy"), (false, "Sell")]);
            ui.separator();
            choice(
                ui,
                &mut self.limit_order,
                &[(false, "Market"), (true, "Limit")],
            );
            let mut short_field = |name: &str, text: &mut String, width: f32| {
                let label = ui.label(muted(name));
                ui.add(TextEdit::singleline(text).desired_width(width))
                    .labelled_by(label.id);
            };
            short_field("Ticker", &mut self.symbol, 130.0);
            short_field("Shares", &mut self.qty, 80.0);
            if self.limit_order {
                short_field("Limit price", &mut self.limit, 90.0);
            }
            if ui
                .add_enabled(!store.busy, main_button("Review order"))
                .clicked()
            {
                match self.read_ticket() {
                    Ok(ticket) => {
                        self.problem.clear();
                        self.confirm = Some(ticket);
                    }
                    Err(problem) => self.problem = problem.into(),
                }
            }
        });
        if !self.problem.is_empty() {
            ui.colored_label(theme::WARN, &self.problem);
        }
    }

    fn read_ticket(&self) -> Result<Ticket, &'static str> {
        let symbol = resolve_ticker(self.symbol.trim(), None)
            .ok_or("Enter a ticker, such as RELIANCE.NS or AAPL.")?;
        let qty = self
            .qty
            .trim()
            .parse()
            .ok()
            .filter(|qty| (1..=MOST_SHARES).contains(qty));
        let qty = qty.ok_or("Enter a whole number of shares, from 1 to 10,00,000.")?;
        let limit = if self.limit_order {
            let price = self
                .limit
                .trim()
                .parse()
                .ok()
                .filter(|price: &f64| price.is_finite() && *price > 0.0);
            Some(price.ok_or("Enter a limit price above 0.")?)
        } else {
            None
        };
        Ok(Ticket {
            symbol,
            buy: self.buy,
            qty,
            limit,
        })
    }

    /// Asks before sending an order. The order shown is the one sent, even if the form changes.
    fn confirm(&mut self, ui: &mut Ui, store: &mut Store) {
        let Some(ticket) = self.confirm.clone() else {
            return;
        };
        let mut close = false;
        let response = Modal::new(Id::unique("confirm-order")).show(ui.ctx(), |ui| {
            ui.set_width(340.0);
            let retry = store.order_to_retry().is_some();
            ui.heading(if retry {
                "Retry this demo order?"
            } else {
                "Place this demo order?"
            });
            let side = if ticket.buy { "Buy" } else { "Sell" };
            let text = format!(
                "{side} {} {}",
                grouped(f64::from(ticket.qty), 0),
                ticket.symbol
            );
            ui.label(RichText::new(text).font(theme::bold(16.0)));
            ui.label(match ticket.limit {
                Some(price) => format!("Limit price: {}", grouped(price, 2)),
                None => "Market order: it uses KellyOS’s price when the order fills.".into(),
            });
            note(ui, "This uses virtual money.");
            ui.horizontal(|ui| {
                if ui
                    .add_enabled(
                        !store.busy,
                        main_button(if retry {
                            "Retry same demo order"
                        } else {
                            "Place demo order"
                        }),
                    )
                    .clicked()
                {
                    store.place(ticket.clone());
                    close = true;
                }
                close |= ui.button("Go back").clicked();
            });
        });
        if close || response.should_close() {
            self.confirm = None;
        }
    }
}

fn funds(ui: &mut Ui, account: &Account) {
    for fund in &account.portfolio.funds {
        let cash = |value: f64| money(value, &fund.currency);
        card(ui, |ui| {
            ui.heading(format!("{} demo account", fund.currency));
            stats(
                ui,
                &[
                    (
                        "Total value",
                        cash(fund.net_worth),
                        "Cash plus the current value of holdings",
                    ),
                    ("Cash", cash(fund.cash), ""),
                    (
                        "Total profit or loss",
                        cash(fund.total_pnl),
                        "Since the demo account started or was reset",
                    ),
                    ("Change today", cash(fund.day_change), ""),
                ],
            );
        });
    }
}

fn titles(ui: &mut Ui, names: &[&str]) {
    for name in names {
        ui.label(muted(*name));
    }
    ui.end_row();
}

fn holdings(ui: &mut Ui, account: &Account, view: &mut AccountView) {
    card(ui, |ui| {
        ui.heading("Holdings");
        let list = &account.portfolio.holdings;
        if list.is_empty() {
            ui.label(muted("No holdings yet."));
            return;
        }
        ScrollArea::horizontal().id_salt("holdings").show(ui, |ui| {
            Grid::new("holdings")
                .striped(true)
                .min_col_width(90.0)
                .show(ui, |ui| {
                    titles(
                        ui,
                        &[
                            "Ticker",
                            "Shares",
                            "Average",
                            "Price",
                            "Value",
                            "Profit or loss",
                        ],
                    );
                    for item in list {
                        let cash = |value: f64| money(value, &item.currency);
                        if ui
                            .button(&item.symbol)
                            .on_hover_text("Use in a demo order")
                            .clicked()
                        {
                            view.symbol = item.symbol.clone();
                        }
                        ui.label(grouped(item.qty, 0));
                        ui.label(cash(item.avg_price));
                        ui.label(cash(item.ltp));
                        ui.label(cash(item.current));
                        let pnl = format!("{} ({}%)", cash(item.pnl), num(item.pnl_pct, 2));
                        ui.colored_label(direction(item.pnl), pnl);
                        ui.end_row();
                    }
                });
        });
    });
}

fn price_text(order: &Order) -> String {
    match (order.fill_price, order.limit_price) {
        (Some(price), _) => money(price, &order.currency),
        (None, Some(limit)) => format!("{} limit", money(limit, &order.currency)),
        (None, None) => "—".into(),
    }
}

fn orders(ui: &mut Ui, account: &Account, store: &mut Store) {
    card(ui, |ui| {
        ui.heading("Orders");
        if account.orders.is_empty() {
            ui.label(muted("No orders yet."));
            return;
        }
        ScrollArea::horizontal().id_salt("orders").show(ui, |ui| {
            Grid::new("orders")
                .striped(true)
                .min_col_width(80.0)
                .show(ui, |ui| {
                    titles(
                        ui,
                        &[
                            "Placed (UTC)",
                            "Ticker",
                            "Side",
                            "Type",
                            "Shares",
                            "Price",
                            "Status",
                            "",
                        ],
                    );
                    for order in account.orders.iter().take(50) {
                        let placed: String = order.created_at.chars().take(16).collect();
                        ui.label(placed.replace('T', " "));
                        ui.label(&order.symbol);
                        ui.label(&order.side);
                        ui.label(&order.kind);
                        ui.label(grouped(order.qty, 0));
                        ui.label(price_text(order));
                        let status = ui.label(&order.status);
                        if let Some(text) = &order.note {
                            status.on_hover_text(text);
                        }
                        if order.status == "OPEN" {
                            if ui
                                .add_enabled(!store.busy, Button::new("Cancel order"))
                                .clicked()
                            {
                                store.cancel(order.id);
                            }
                        } else {
                            ui.label("");
                        }
                        ui.end_row();
                    }
                });
        });
        if account.orders.len() > 50 {
            note(ui, "Showing the latest 50 orders.");
        }
    });
}
