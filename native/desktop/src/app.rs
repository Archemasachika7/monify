//! The main window: command line, market list, panes and account.
use crate::Hooks;
use crate::account::AccountView;
use crate::journey::{Journey, Outcome as Trip};
use crate::launch::Launch;
use crate::panels::{self, View};
use crate::platform::HAS_TOOLS;
use crate::promises::{Outcome, Promises};
use crate::store::{Load, Store};
use crate::theme;
use crate::tour::{Signals, Targets, Tour};
use crate::welcome::{Balance, Welcome};
use crate::widgets::{brand, change, empty, muted, note};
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
    /// The money film that plays once after logging in.
    welcome: Option<Welcome>,
    /// The first-open film, the three promises and the tour (MOTION_STORY.md).
    launch: Option<Launch>,
    /// The 3D opening trip, "What is money?". The flat launch film is used if the GPU cannot draw it.
    journey: Option<Journey>,
    promises: Option<Promises>,
    tour: Option<Tour>,
    /// Where tour targets were drawn this frame, and how many tickers have been picked.
    targets: Targets,
    picks: u64,
    hooks: Hooks,
    /// Reduced motion is on (Windows animation effects off, or Android "Remove animations"): films are skipped.
    still: bool,
    /// Whether the on-screen keyboard was last asked to show.
    keyboard: bool,
    /// On a narrow screen the market list is hidden until opened.
    markets_open: bool,
    /// The moving index strip under the top bar.
    ticker: crate::ticker::Ticker,
}

impl App {
    pub fn new(ctx: &Context, store: Store, workspace: Workspace, hooks: Hooks) -> Self {
        theme::apply(ctx);
        store.attach(ctx);
        let still = hooks.reduced_motion || crate::platform::reduced_motion();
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
            welcome: None,
            launch: None,
            journey: (!crate::launch::seen()).then(crate::launch::remember).filter(|_| !still).map(|_| Journey::new()),
            promises: None,
            tour: None,
            targets: Targets::default(),
            picks: 0,
            hooks,
            still,
            keyboard: false,
            markets_open: false,
            ticker: crate::ticker::Ticker::default(),
        }
        .with_test_film()
    }

    /// Test builds only: starts the film named in MONIFY_TEST_FILM instead of the first-open intro.
    fn with_test_film(self) -> Self {
        #[cfg(feature = "test-hooks")]
        if let Ok(film) = std::env::var("MONIFY_TEST_FILM") {
            let mut app = self;
            app.launch = (film == "launch").then(Launch::new);
            app.journey = (film == "journey").then(Journey::new);
            app.promises = (film == "promises").then(Promises::new);
            app.tour = (film == "tour").then(Tour::new);
            return app;
        }
        self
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
                self.message = format!("{code} needs NSE data, which is turned off in KellyOS.");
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

    /// Screens narrower than this, such as phones, get a compact layout.
    fn narrow(ui: &Ui) -> bool {
        ui.ctx().content_rect().width() < 760.0
    }

    fn top_bar(&mut self, ui: &mut Ui) {
        if Self::narrow(ui) {
            ui.horizontal_wrapped(|ui| {
                brand(ui);
                ui.label(RichText::new("KellyOS").font(theme::bold(18.0)));
                for (page, name) in [(Page::Desk, "Desk"), (Page::Account, "Account")] {
                    let tab = ui.selectable_value(&mut self.page, page, name);
                    if page == Page::Account {
                        self.targets.account_tab = Some(tab.rect);
                    }
                }
                self.targets.markets =
                    Some(ui.toggle_value(&mut self.markets_open, "Markets").rect);
                // One pane fills a phone screen; these choose which pane to show.
                if self.workspace.layout > 1 && self.page == Page::Desk {
                    for pane in 0..self.workspace.layout {
                        ui.selectable_value(
                            &mut self.workspace.focus,
                            pane,
                            format!("P{}", pane + 1),
                        );
                    }
                }
                if ui.button("Help").clicked() {
                    self.help = true;
                }
            });
            let width = ui.available_width();
            self.command_line(ui, width);
            if !self.message.is_empty() {
                ui.colored_label(theme::WARN, &self.message);
            }
            return;
        }
        ui.horizontal(|ui| {
            brand(ui);
            ui.label(RichText::new("KellyOS").font(theme::bold(20.0)));
            ui.add_space(6.0);
            let width = (ui.available_width() - 550.0).max(120.0);
            self.command_line(ui, width);

            for (page, name) in [(Page::Desk, "Desk"), (Page::Account, "Account")] {
                let tab = ui.selectable_value(&mut self.page, page, name);
                if page == Page::Account {
                    self.targets.account_tab = Some(tab.rect);
                }
            }
            if HAS_TOOLS {
                ui.menu_button("Tools", |ui| {
                    for &(code, label, _) in crate::tools::TOOLS {
                        if ui.button(label).clicked() {
                            let active = &self.workspace.panes[self.workspace.focus].symbol;
                            self.message =
                                crate::tools::open(self.store.server(), code, Some(active))
                                    .err()
                                    .unwrap_or_default();
                            ui.close();
                        }
                    }
                });
            }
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

    fn command_line(&mut self, ui: &mut Ui, width: f32) {
        let edit = TextEdit::singleline(&mut self.command)
            .id(Id::unique(COMMAND))
            .hint_text("Type a ticker and code, such as TCS VOL. Press / to start.")
            .font(theme::bold(16.0))
            .desired_width(width);
        let response = ui.add_sized([width, 34.0], edit);
        self.targets.command = Some(response.rect);
        // Screen readers need a name, because the hint disappears once there is text.
        // (egui's screen-reader support is not available in Android's NativeActivity.)
        #[cfg(not(target_os = "android"))]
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
    }

    fn tape(&mut self, ui: &mut Ui) {
        let picked = self
            .ticker
            .show(ui, &self.store.indices, self.store.connected);
        self.pick(picked);
    }

    /// Opens a ticker on the Desk.
    fn pick(&mut self, symbol: Option<String>) {
        if let Some(symbol) = symbol {
            self.picks += 1;
            self.markets_open = false;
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
        if Self::narrow(ui) {
            // A phone shows one pane at a time; the P1 to P4 buttons switch between them.
            let focus = self.workspace.focus.min(self.workspace.layout - 1);
            self.targets.pane = Some(area);
            let picked = self.pane(ui, focus, area);
            ui.advance_cursor_after_rect(area);
            self.pick(picked);
            return;
        }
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
            if index == self.workspace.focus {
                self.targets.pane = Some(rect);
            }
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
            ui.horizontal(|ui| {
                if ui.button("Play the intro").clicked() {
                    if crate::journey::failed() {
                        self.launch = Some(Launch::new());
                    } else {
                        self.journey = Some(Journey::new());
                    }
                }
                if ui.button("Take the tour").clicked() {
                    self.page = Page::Desk;
                    self.tour = Some(Tour::new());
                }
                ui.button("Close").clicked()
            })
            .inner
        });
        if response.inner
            || response.should_close()
            || self.launch.is_some()
            || self.journey.is_some()
            || self.tour.is_some()
        {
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
        self.targets = Targets::default();
        if let Some(signup) = self.store.welcome.take() {
            // The film ends by zooming into the account, where the practice money now is.
            let name = self
                .store
                .user
                .as_ref()
                .map(|user| user.name.clone())
                .unwrap_or_default();
            if self.still {
                // No film: go straight to the account, where the practice money now is.
                if signup {
                    self.promises = Some(Promises::new());
                }
            } else {
                self.welcome = Some(Welcome::new(signup, name));
            }
            self.page = Page::Account;
        }
        if self.welcome.is_none()
            && self.launch.is_none()
            && self.journey.is_none()
            && self.promises.is_none()
        {
            self.shortcuts(&ctx);
        }

        // Keeps the app clear of Android's status bar at the top and navigation bar at the bottom.
        if let Some(insets) = &self.hooks.insets {
            let [top, bottom] = insets();
            let ppp = ctx.pixels_per_point();
            let safe = Frame::new().fill(theme::bg());
            for (name, size, at_top) in [
                ("safe-top", top / ppp, true),
                ("safe-bottom", bottom / ppp, false),
            ] {
                if size > 0.5 {
                    let panel = if at_top {
                        Panel::top(name)
                    } else {
                        Panel::bottom(name)
                    };
                    panel
                        .frame(safe)
                        .exact_size(size)
                        .resizable(false)
                        .show(ui, |_| {});
                }
            }
        }
        let bar = Frame::new().fill(theme::bg()).inner_margin(8);
        Panel::top("top").frame(bar).show(ui, |ui| self.top_bar(ui));
        if !self.store.indices.is_empty() {
            let frame = Frame::new().fill(theme::bg()).inner_margin(6);
            Panel::top("tape").frame(frame).show(ui, |ui| self.tape(ui));
        }
        Panel::bottom("status")
            .frame(bar)
            .show(ui, |ui| self.status_bar(ui));
        let narrow = ctx.content_rect().width() < 760.0;
        if !narrow || self.markets_open {
            let list = Panel::left("markets")
                .frame(bar)
                .exact_size(if narrow { 150.0 } else { 176.0 })
                .resizable(false)
                .show(ui, |ui| self.market_list(ui));
            if !narrow {
                self.targets.markets = Some(list.response.rect);
            }
        }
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
                (None, _) => empty(ui, "Connecting to KellyOS…", true),
                (Some(false), _) if !loaded => {
                    let server = self.store.server();
                    let text = format!(
                        "{} Start KellyOS at {server}, then try again.",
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
        if let Some(welcome) = &mut self.welcome {
            let worth = |currency: &str| match &self.store.account {
                Load::Ready(account) => account
                    .portfolio
                    .funds
                    .iter()
                    .find(|fund| fund.currency == currency)
                    .map(|fund| fund.net_worth),
                _ => None,
            };
            #[cfg_attr(not(feature = "test-hooks"), allow(unused_mut))]
            let mut balance = Balance {
                inr: worth("INR"),
                usd: worth("USD"),
            };
            #[cfg(feature = "test-hooks")]
            if std::env::var_os("MONIFY_TEST_FILM").is_some() && balance.inr.is_none() {
                balance = Balance {
                    inr: Some(1_000_000.0),
                    usd: Some(10_000.0),
                };
            }
            if !welcome.show(&ctx, &balance) {
                // After a first sign-up, the three promises follow the film.
                if welcome.is_signup() {
                    self.promises = Some(Promises::new());
                }
                self.welcome = None;
            }
        } else if let Some(promises) = &mut self.promises {
            match promises.show(&ctx) {
                Outcome::Showing => {}
                Outcome::Done => self.promises = None,
                Outcome::Tour => {
                    self.promises = None;
                    self.page = Page::Desk;
                    self.tour = Some(Tour::new());
                }
            }
        } else if let Some(tour) = &mut self.tour {
            let focus = self.workspace.focus.min(self.workspace.layout - 1);
            let signals = Signals {
                pane_code: self.workspace.panes[focus].code.clone(),
                picks: self.picks,
                orders: self.store.orders_placed,
                on_account: self.page == Page::Account,
            };
            let mut targets = self.targets.clone();
            targets.ticket = self.account.ticket_rect;
            targets.funds = self.account.funds_rect;
            if !tour.show(&ctx, &targets, &signals) {
                self.tour = None;
            }
        }
        // The first-open film covers everything, including the films above.
        if let Some(launch) = &mut self.launch
            && !launch.show(&ctx)
        {
            self.launch = None;
        }
        // The 3D trip covers everything too. If the GPU refuses it, the flat film plays instead.
        if self.journey.is_some() && crate::journey::failed() {
            self.journey = None;
            self.launch = Some(Launch::new());
        }
        let trip = self.journey.as_mut().map(|journey| journey.show(&ctx));
        if let Some(trip) = trip.filter(|trip| *trip != Trip::Showing) {
            self.journey = None;
            match trip {
                Trip::Showing | Trip::Desk => self.page = Page::Desk,
                Trip::LogIn => {
                    self.page = Page::Account;
                    self.account.signup = false;
                }
                Trip::SignUp => {
                    self.page = Page::Account;
                    self.account.signup = true;
                }
                Trip::Trade => self.page = Page::Account,
                Trip::Tool(code) => {
                    if let Err(message) = crate::tools::open(self.store.server(), code, None) {
                        self.message = message;
                    }
                }
            }
        }

        // Android shows its on-screen keyboard only when asked, so ask whenever a text field is in use.
        if let Some(keyboard) = &self.hooks.keyboard {
            let wanted = ctx.egui_wants_keyboard_input();
            if wanted != self.keyboard {
                self.keyboard = wanted;
                keyboard(wanted);
            }
        }

        if self.workspace != self.saved {
            self.workspace.save();
            self.saved = self.workspace.clone();
        }
    }
}
