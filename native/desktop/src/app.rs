//! The main window: command line, market list, panes and account.
use crate::account::AccountView;
use crate::panels::{self, View};
use crate::store::{Load, Store};
use crate::theme;
use crate::widgets::{brand, change, empty, grouped, muted, note};
use crate::workspace::{PANELS, Workspace, is_panel};
use eframe::egui::{
    Align, Button, CentralPanel, ComboBox, Context, Event, Frame, Grid, Id, Key, Layout, Modal,
    Modifiers, Panel, Rect, RichText, ScrollArea, Stroke, StrokeKind, TextEdit, Ui, UiBuilder,
    pos2, vec2,
};
use monify_engine::commands::{Command, INDIA, US, parse_command, short};

const COMMAND: &str = "command-line";
const MOST_COMMANDS: usize = 50;

#[derive(Clone, Copy, PartialEq)]
enum Page {
    Desk,
    Account,
}

pub struct App {
    store: Store,
    workspace: Workspace,
    saved: Workspace,
    views: [View; 4],
    account: AccountView,
    page: Page,
    command: String,
    /// Earlier commands, oldest first. The Up and Down keys go through them.
    earlier: Vec<String>,
    earlier_at: usize,
    message: String,
    help: bool,
    /// The page and number of panes now shown, and when they first appeared, so a change can fade in.
    view: (Page, usize),
    shown_at: f64,
}

impl App {
    pub fn new(ctx: &Context, store: Store, workspace: Workspace) -> Self {
        theme::apply(ctx);
        store.attach(ctx);
        Self {
            store,
            saved: workspace.clone(),
            workspace,
            views: Default::default(),
            account: AccountView::default(),
            page: Page::Desk,
            command: String::new(),
            earlier: Vec::new(),
            earlier_at: 0,
            message: String::new(),
            help: false,
            view: (Page::Desk, 0),
            shown_at: 0.0,
        }
    }

    fn run_command(&mut self) {
        let text = self.command.trim().to_string();
        match parse_command(&text) {
            Err(message) => {
                self.message = message;
                return;
            }
            Ok(Command::Help) => self.help = true,
            Ok(Command::Layout(panes)) => {
                self.workspace.set_layout(panes);
                self.page = Page::Desk;
            }
            Ok(Command::Link {
                code: "TRADE",
                symbol,
            }) => {
                let active = &self.workspace.panes[self.workspace.focus].symbol;
                self.account.symbol = symbol.unwrap_or_else(|| active.clone());
                self.page = Page::Account;
            }
            Ok(Command::Link { code, symbol }) => {
                if let Err(message) =
                    crate::tools::open(self.store.server(), code, symbol.as_deref())
                {
                    self.message = message;
                    return;
                }
            }
            Ok(Command::Panel {
                code: Some(code), ..
            }) if !is_panel(code) => {
                self.message = format!("{code} needs NSE data, which is turned off in Monify.");
                return;
            }
            Ok(Command::Panel { code, symbol, peer }) => {
                self.workspace
                    .apply(code, symbol.as_deref(), peer.as_deref());
                self.page = Page::Desk;
            }
        }
        if self.earlier.last() != Some(&text) {
            self.earlier.push(text);
            if self.earlier.len() > MOST_COMMANDS {
                self.earlier.remove(0);
            }
        }
        self.earlier_at = self.earlier.len();
        self.command.clear();
        self.message.clear();
    }

    fn shortcuts(&mut self, ctx: &Context) {
        let typing = ctx.text_edit_focused();
        let (to_command, pane, help) = ctx.input_mut(|input| {
            let slash = !typing
                && input
                    .events
                    .iter()
                    .any(|event| matches!(event, Event::Text(text) if text == "/"));
            if slash {
                // Stops the slash itself from being typed into the command line.
                input
                    .events
                    .retain(|event| !matches!(event, Event::Text(text) if text == "/"));
            }
            let keys = [Key::Num1, Key::Num2, Key::Num3, Key::Num4];
            let pane = keys
                .iter()
                .position(|key| input.consume_key(Modifiers::CTRL, *key));
            let to_command = input.consume_key(Modifiers::CTRL, Key::K) || slash;
            (
                to_command,
                pane,
                input.consume_key(Modifiers::NONE, Key::F1),
            )
        });
        if to_command {
            ctx.memory_mut(|memory| memory.request_focus(Id::unique(COMMAND)));
        }
        if let Some(pane) = pane.filter(|pane| *pane < self.workspace.layout) {
            self.workspace.focus = pane;
            self.page = Page::Desk;
        }
        self.help |= help;
    }

    fn top_bar(&mut self, ui: &mut Ui) {
        ui.horizontal(|ui| {
            brand(ui);
            ui.label(RichText::new("Monify").font(theme::bold(20.0)));
            ui.add_space(6.0);
            let width = (ui.available_width() - 550.0).max(120.0);
            let edit = TextEdit::singleline(&mut self.command)
                .id(Id::unique(COMMAND))
                .hint_text("Type a ticker and code, such as TCS VOL. Press / to start.")
                .font(theme::bold(16.0))
                .desired_width(width);
            let response = ui.add_sized([width, 34.0], edit);
            // Screen readers need a name, because the hint disappears once there is text.
            ui.ctx()
                .accesskit_node_builder(response.id, |node| node.set_label("Command line"));
            if response.changed() {
                self.message.clear();
            }
            let (enter, up, down) = ui.input(|input| {
                (
                    input.key_pressed(Key::Enter),
                    input.key_pressed(Key::ArrowUp),
                    input.key_pressed(Key::ArrowDown),
                )
            });
            if response.lost_focus() && enter {
                self.run_command();
                response.request_focus();
            } else if response.has_focus() && (up || down) && !self.earlier.is_empty() {
                let last = self.earlier.len();
                self.earlier_at = if up {
                    self.earlier_at.saturating_sub(1)
                } else {
                    (self.earlier_at + 1).min(last)
                };
                self.command = self
                    .earlier
                    .get(self.earlier_at)
                    .cloned()
                    .unwrap_or_default();
            }

            for (page, name) in [(Page::Desk, "Desk"), (Page::Account, "Account")] {
                ui.selectable_value(&mut self.page, page, name);
            }
            ui.menu_button("Tools", |ui| {
                for &(code, label, _) in crate::tools::TOOLS {
                    if ui.button(label).clicked() {
                        let active = &self.workspace.panes[self.workspace.focus].symbol;
                        self.message = crate::tools::open(self.store.server(), code, Some(active))
                            .err()
                            .unwrap_or_default();
                        ui.close();
                    }
                }
            });
            ui.separator();
            for panes in [1, 2, 4] {
                let about = format!("Show {panes} {}", if panes == 1 { "pane" } else { "panes" });
                let chosen = self.workspace.layout == panes;
                if ui
                    .selectable_label(chosen, panes.to_string())
                    .on_hover_text(about)
                    .clicked()
                {
                    self.workspace.set_layout(panes);
                    self.page = Page::Desk;
                }
            }
            ui.separator();
            if ui.button("Refresh").clicked() {
                self.store.refresh_all();
            }
            if ui.button("Help").clicked() {
                self.help = true;
            }
        });
        if !self.message.is_empty() {
            ui.colored_label(theme::WARN, &self.message);
        }
    }

    fn tape(&mut self, ui: &mut Ui) {
        let mut picked = None;
        ScrollArea::horizontal().id_salt("tape").show(ui, |ui| {
            ui.horizontal(|ui| {
                for item in &self.store.indices {
                    let Some(quote) = &item.quote else { continue };
                    let name = Button::new(muted(&item.label)).frame(false);
                    if ui
                        .add(name)
                        .on_hover_text(format!("Show {}", item.symbol))
                        .clicked()
                    {
                        picked = Some(item.symbol.clone());
                    }
                    ui.label(grouped(quote.price, 2));
                    change(ui, quote.change_pct);
                    ui.add_space(12.0);
                }
            });
        });
        self.pick(picked);
    }

    /// Opens a ticker on the Desk.
    fn pick(&mut self, symbol: Option<String>) {
        if let Some(symbol) = symbol {
            self.workspace.apply(None, Some(&symbol), None);
            self.page = Page::Desk;
        }
    }

    fn market_list(&mut self, ui: &mut Ui) {
        let active = self.workspace.panes[self.workspace.focus].symbol.clone();
        let mut picked = None;
        let mut watch_change = None;
        ScrollArea::vertical().id_salt("markets").show(ui, |ui| {
            if let Load::Ready(account) = &self.store.account
                && self.store.user.is_some()
            {
                ui.label(RichText::new("Watchlist").font(theme::bold(14.0)));
                let watching = account.watchlist.iter().any(|item| item.symbol == active);
                let label = if watching {
                    format!("Remove {active}")
                } else {
                    format!("Watch {active}")
                };
                if ui
                    .add_enabled(!self.store.busy, Button::new(label))
                    .clicked()
                {
                    watch_change = Some(!watching);
                }
                if account.watchlist.is_empty() {
                    note(ui, "Your watchlist is empty.");
                }
                for item in &account.watchlist {
                    ui.horizontal(|ui| {
                        if ui
                            .selectable_label(active == item.symbol, short(&item.symbol))
                            .clicked()
                        {
                            picked = Some(item.symbol.clone());
                        }
                        if let Some(quote) = &item.quote {
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                change(ui, quote.change_pct)
                            });
                        }
                    });
                }
                ui.add_space(10.0);
            }
            for (name, symbols) in [("India", INDIA), ("US", US)] {
                ui.label(RichText::new(name).font(theme::bold(14.0)));
                for symbol in symbols {
                    if ui
                        .selectable_label(active == symbol, short(symbol))
                        .clicked()
                    {
                        picked = Some(symbol.to_string());
                    }
                }
                ui.add_space(10.0);
            }
        });
        self.pick(picked);
        if let Some(add) = watch_change {
            self.store.watch(active, add);
        }
    }

    fn status_bar(&mut self, ui: &mut Ui) {
        ui.horizontal(|ui| {
            match self.store.connected {
                Some(true) => ui.label(muted(format!("Connected to {}", self.store.server()))),
                Some(false) => ui.colored_label(
                    theme::WARN,
                    format!("Not connected. {}", self.store.connection_error),
                ),
                None => ui.label(muted("Connecting…")),
            };
            if let Some(notice) = &self.store.notice {
                ui.separator();
                ui.colored_label(
                    if notice.problem {
                        theme::WARN
                    } else {
                        theme::UP
                    },
                    &notice.text,
                );
                if ui.small_button("Dismiss").clicked() {
                    self.store.notice = None;
                }
            }
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let Some(name) = self.store.user.as_ref().map(|user| user.name.clone()) else {
                    ui.label(muted("Not logged in"));
                    return;
                };
                if ui
                    .add_enabled(!self.store.busy, Button::new("Log out").small())
                    .clicked()
                {
                    self.store.log_out();
                }
                ui.label(muted(name));
            });
        });
    }

    fn desk(&mut self, ui: &mut Ui) {
        let area = ui.available_rect_before_wrap();
        let gap = 6.0;
        let (columns, rows) = match self.workspace.layout {
            1 => (1, 1),
            2 => (2, 1),
            _ => (2, 2),
        };
        let size = vec2(
            (area.width() - gap * (columns - 1) as f32) / columns as f32,
            (area.height() - gap * (rows - 1) as f32) / rows as f32,
        );
        let mut picked = None;
        for index in 0..self.workspace.layout {
            let (column, row) = (index % columns, index / columns);
            let corner = pos2(
                area.left() + (size.x + gap) * column as f32,
                area.top() + (size.y + gap) * row as f32,
            );
            let rect = Rect::from_min_size(corner, size);
            let chosen = self.pane(ui, index, rect);
            if chosen.is_some() {
                picked = chosen;
            }
        }
        ui.advance_cursor_after_rect(area);
        self.pick(picked);
    }

    fn pane(&mut self, ui: &mut Ui, index: usize, rect: Rect) -> Option<String> {
        // Only clicks on this layer count, so choosing from a menu above a pane does not select the pane.
        let layer = ui.layer_id();
        let press = ui.input(|input| {
            input
                .pointer
                .any_pressed()
                .then(|| input.pointer.interact_pos())
                .flatten()
        });
        if let Some(at) = press.filter(|at| rect.contains(*at))
            && ui.ctx().layer_id_at(at) == Some(layer)
        {
            self.workspace.focus = index;
        }
        let focused = self.workspace.focus == index;
        // The lime edge moves to the chosen pane over 0.15 seconds.
        let glow =
            ui.ctx()
                .animate_bool_with_time(Id::unique("pane-focus").with(index), focused, 0.15);
        let edge = theme::line().lerp_to_gamma(theme::FOCUS, glow);
        ui.painter().rect_filled(rect, 6.0, theme::panel());
        ui.painter()
            .rect_stroke(rect, 6.0, Stroke::new(1.0, edge), StrokeKind::Inside);

        let id = Id::unique("pane").with(index);
        let inside = UiBuilder::new().id_salt(id).max_rect(rect.shrink(10.0));
        ui.scope_builder(inside, |ui| {
            ui.set_clip_rect(rect.shrink(2.0));
            let pane = &mut self.workspace.panes[index];
            ui.horizontal(|ui| {
                ComboBox::from_id_salt(id.with("code"))
                    .width(150.0)
                    .selected_text(pane_title(&pane.code))
                    .show_ui(ui, |ui| {
                        for (code, _, about) in PANELS {
                            let text = pane_title(code);
                            ui.selectable_value(&mut pane.code, code.to_string(), text)
                                .on_hover_text(about);
                        }
                    });
                ui.label(RichText::new(short(&pane.symbol)).font(theme::bold(15.0)));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let about = "Keep this ticker when you choose another one elsewhere";
                    ui.toggle_value(&mut pane.pinned, "Pin")
                        .on_hover_text(about);
                });
            });
            ui.separator();
            let pane = pane.clone();
            ScrollArea::vertical()
                .id_salt(id.with("body"))
                .auto_shrink(false)
                .show(ui, |ui| {
                    panels::show(ui, id, &pane, &mut self.views[index], &mut self.store)
                })
                .inner
        })
        .inner
    }

    fn help(&mut self, ctx: &Context) {
        if !self.help {
            return;
        }
        let response = Modal::new(Id::unique("help")).show(ctx, |ui| {
            ui.set_width(540.0);
            ui.heading("Commands");
            ui.label("Type a ticker, a code, or both, then press Enter. For example: TCS VOL.");
            Grid::new("help-codes").striped(true).show(ui, |ui| {
                for (code, name, about) in PANELS {
                    ui.label(RichText::new(code).font(theme::bold(14.0)));
                    ui.label(name);
                    ui.label(muted(about));
                    ui.end_row();
                }
            });
            ui.label("HDFCBANK ICICIBANK PAIR compares two stocks. AAPL US chooses the US market.");
            ui.label("TRADE opens a demo order. LAYOUT 1, 2 or 4 changes the number of panes.");
            ui.heading("Keys");
            ui.label("/ or Ctrl+K: command line. Up and Down: earlier commands.");
            ui.label("Ctrl+1 to Ctrl+4: choose a pane. F1: help.");
            ui.label("On the price chart, drag to move, use Ctrl+scroll to zoom, and double-click to show everything.");
            ui.button("Close").clicked()
        });
        if response.inner || response.should_close() {
            self.help = false;
        }
    }
}

fn pane_title(code: &str) -> String {
    let name = PANELS
        .iter()
        .find(|panel| panel.0 == code)
        .map_or("", |panel| panel.1);
    format!("{code}  {name}")
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        theme::follow_windows(&ctx);
        self.store.update(&ctx);
        self.shortcuts(&ctx);

        let bar = Frame::new().fill(theme::bg()).inner_margin(8);
        Panel::top("top").frame(bar).show(ui, |ui| self.top_bar(ui));
        if !self.store.indices.is_empty() {
            let frame = Frame::new().fill(theme::bg()).inner_margin(6);
            Panel::top("tape").frame(frame).show(ui, |ui| self.tape(ui));
        }
        Panel::bottom("status")
            .frame(bar)
            .show(ui, |ui| self.status_bar(ui));
        Panel::left("markets")
            .frame(bar)
            .exact_size(176.0)
            .resizable(false)
            .show(ui, |ui| self.market_list(ui));
        let main = Frame::new().fill(theme::bg()).inner_margin(6);
        CentralPanel::default().frame(main).show(ui, |ui| {
            // A new page or layout fades in over 0.18 seconds.
            let view = (self.page, self.workspace.layout);
            let now = ctx.input(|input| input.time);
            if view != self.view {
                self.view = view;
                self.shown_at = now;
            }
            let fade = ((now - self.shown_at) / 0.18).clamp(0.0, 1.0) as f32;
            if fade < 1.0 {
                ctx.request_repaint();
                ui.multiply_opacity(1.0 - (1.0 - fade).powi(3));
            }
            let loaded = !self.store.indices.is_empty();
            match (self.store.connected, self.page) {
                (None, _) => empty(ui, "Connecting to Monify…", true),
                (Some(false), _) if !loaded => {
                    let server = self.store.server();
                    let text = format!(
                        "{} Start Monify at {server}, then try again.",
                        self.store.connection_error
                    );
                    empty(ui, &text, false);
                    ui.vertical_centered(|ui| {
                        if ui.button("Try again").clicked() {
                            self.store.check();
                        }
                    });
                }
                (_, Page::Desk) => self.desk(ui),
                (_, Page::Account) => self.account.show(ui, &mut self.store),
            }
        });
        self.help(&ctx);

        if self.workspace != self.saved {
            self.workspace.save();
            self.saved = self.workspace.clone();
        }
    }
}
