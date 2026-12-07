//! Loads data on worker threads, so the window never waits for the network.
use crate::api::{
    Account, ApiError, AssistantReply, Client, IndexItem, NewsReply, Order, Reply, Ticket, User,
    order_request_id,
};
use eframe::egui::Context;
use monify_engine::commands::market_of;
use monify_engine::data::History;
use monify_engine::sessions::completed_bars;
use std::collections::HashMap;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const WORKERS: usize = 4;
const KEEP_HISTORY: Duration = Duration::from_secs(10 * 60);
const REFRESH: Duration = Duration::from_secs(60);
const RECONNECT: Duration = Duration::from_secs(5);

#[derive(Clone)]
pub enum Load<T> {
    Loading,
    Ready(T),
    Failed(String),
}

/// One stock's completed days. `version` changes with each download, so saved results know when they are out of date.
pub struct Loaded {
    pub history: History,
    pub source: Option<String>,
    pub version: u64,
}

struct Saved {
    at: Instant,
    updating: bool,
    state: Load<Arc<Loaded>>,
}

pub struct Notice {
    pub text: String,
    pub problem: bool,
}

/// Replies about an account include the login they belong to. Replies for an earlier login are ignored.
enum Message {
    Health(Reply<()>),
    Indices(Reply<Vec<IndexItem>>),
    History(String, Reply<Loaded>),
    /// KellyOS was not answering at startup, so this history was not requested.
    Skipped(String),
    Me(u64, Reply<Option<User>>),
    LoggedIn(u64, Reply<(User, Option<String>)>),
    LoggedOut(Option<String>),
    Account(u64, Reply<Account>),
    Ordered(u64, Reply<Order>),
    Cancelled(u64, Reply<()>),
    WatchChanged(u64, Reply<()>),
    News(u64, String, Reply<NewsReply>),
    Asked(u64, String, Reply<AssistantReply>),
}

/// How long headlines are kept before asking again. The server also caches them for 15 minutes.
const KEEP_NEWS: Duration = Duration::from_secs(15 * 60);

struct SavedNews {
    at: Instant,
    loading: bool,
    state: Load<Arc<NewsReply>>,
}

/// One question to the side bot and, once it arrives, its answer or the reason there is none.
pub struct AskTurn {
    pub question: String,
    pub reply: Option<Result<AssistantReply, String>>,
}

type Task = Box<dyn FnOnce(&Client) -> Message + Send>;

pub struct Store {
    client: Arc<Client>,
    /// Set when the window opens. Work can start before then.
    screen: Arc<OnceLock<Context>>,
    tasks: Sender<Task>,
    messages: Receiver<Message>,
    histories: HashMap<String, Saved>,
    next_version: u64,
    login: u64,
    /// Nothing until the first check finishes.
    pub connected: Option<bool>,
    pub connection_error: String,
    checked: Option<Instant>,
    checking: bool,
    pub indices: Vec<IndexItem>,
    pub user: Option<User>,
    /// True while the saved login is being checked.
    pub checking_login: bool,
    pub account: Load<Arc<Account>>,
    /// Why the last account update failed, if an older copy is still shown.
    pub account_error: Option<String>,
    account_at: Option<Instant>,
    account_loading: bool,
    /// True while logging in or out, or sending or cancelling an order.
    pub busy: bool,
    pending_order: Option<(Ticket, String)>,
    pub notice: Option<Notice>,
    /// Whether the login being sent creates an account.
    signing_up: bool,
    /// Set once after a login or sign-up succeeds, so the app can play its welcome film.
    /// True means a new account. A saved login found at startup does not set it.
    pub welcome: Option<bool>,
    /// How many demo orders have been confirmed by the server in this session (for the tour).
    pub orders_placed: u64,
    news: HashMap<String, SavedNews>,
    /// The side bot's conversation for each stock in this session.
    pub asks: HashMap<String, Vec<AskTurn>>,
    pub asking: bool,
    /// Set when the server says news or the side bot is turned off.
    pub news_off: bool,
    pub ask_off: bool,
}

fn now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |time| time.as_secs_f64())
}

fn load_history(client: &Client, symbol: &str, version: u64) -> Reply<Loaded> {
    let chart = client.chart(symbol)?;
    let bars = completed_bars(&chart.bars, market_of(symbol), now());
    if bars.is_empty() {
        return Err(ApiError {
            message: format!(
                "No daily history for {symbol}. Check the ticker, or add US or IN after it."
            ),
            status: None,
        });
    }
    Ok(Loaded {
        history: History {
            symbol: symbol.to_string(),
            bars,
        },
        source: chart.source,
        version,
    })
}

impl Store {
    /// Starts checking KellyOS and loading these tickers. This runs while the window is opening, because
    /// starting the graphics is the slowest part of opening the app.
    pub fn start(server: String, symbols: Vec<String>) -> Self {
        let mut store = Self::new(server);
        store.check();
        // Having these ready stops the screen from moving down when they appear.
        store.run(|client| Message::Indices(client.health().and_then(|()| client.indices())));
        // Prices are requested only if KellyOS is answering. All of these requests share one check.
        let answering = Arc::new(OnceLock::new());
        for symbol in symbols {
            if !store.histories.contains_key(&symbol) {
                store.load(&symbol, Some(answering.clone()));
            }
        }
        store
    }

    /// Connects the window, so new replies make it redraw.
    pub fn attach(&self, ctx: &Context) {
        // This is called once, so the window cannot already be set.
        let _ = self.screen.set(ctx.clone());
    }

    fn new(server: String) -> Self {
        let client = Arc::new(Client::new(server));
        let screen = Arc::new(OnceLock::<Context>::new());
        let (tasks, waiting) = channel::<Task>();
        let (reply, messages) = channel();
        let waiting = Arc::new(Mutex::new(waiting));
        for _ in 0..WORKERS {
            let (client, waiting, reply, screen) = (
                client.clone(),
                waiting.clone(),
                reply.clone(),
                screen.clone(),
            );
            thread::spawn(move || {
                loop {
                    // The lock is released before the task starts, so tasks can run at the same time.
                    let task = waiting
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .recv();
                    let Ok(task) = task else { return };
                    if reply.send(task(&client)).is_err() {
                        return;
                    }
                    // Replies that arrive earlier are handled when the first screen is drawn.
                    if let Some(ctx) = screen.get() {
                        ctx.request_repaint();
                    }
                }
            });
        }
        let checking_login = client.has_session();
        Self {
            client,
            screen,
            tasks,
            messages,
            histories: HashMap::new(),
            next_version: 0,
            login: 0,
            connected: None,
            connection_error: String::new(),
            checked: None,
            checking: false,
            indices: Vec::new(),
            user: None,
            checking_login,
            account: Load::Loading,
            account_error: None,
            account_at: None,
            account_loading: false,
            busy: false,
            pending_order: None,
            notice: None,
            signing_up: false,
            welcome: None,
            orders_placed: 0,
            news: HashMap::new(),
            asks: HashMap::new(),
            asking: false,
            news_off: false,
            ask_off: false,
        }
    }

    pub fn server(&self) -> &str {
        self.client.server()
    }

    fn run(&self, task: impl FnOnce(&Client) -> Message + Send + 'static) {
        // Sending fails only if every worker has stopped, which happens when the app closes.
        let _ = self.tasks.send(Box::new(task));
    }

    fn tell(&mut self, text: impl Into<String>, problem: bool) {
        self.notice = Some(Notice {
            text: text.into(),
            problem,
        });
    }

    /// Handles new replies and starts any updates that are due. Runs before each frame is drawn.
    pub fn update(&mut self, ctx: &Context) {
        while let Ok(message) = self.messages.try_recv() {
            self.receive(message);
        }
        let wait = if self.connected == Some(true) {
            REFRESH
        } else {
            RECONNECT
        };
        if !self.checking && self.checked.is_none_or(|at| at.elapsed() >= wait) {
            self.check();
        }
        let account_due = self.account_at.is_none_or(|at| at.elapsed() >= REFRESH);
        if self.user.is_some() && self.connected == Some(true) && account_due {
            self.refresh_account();
        }
        ctx.request_repaint_after(wait);
    }

    pub fn check(&mut self) {
        if !self.checking {
            self.checking = true;
            self.run(|client| Message::Health(client.health()));
        }
    }

    fn receive(&mut self, message: Message) {
        match message {
            Message::Health(reply) => {
                self.checking = false;
                self.checked = Some(Instant::now());
                let was_connected = self.connected == Some(true);
                self.connected = Some(reply.is_ok());
                match reply {
                    Err(error) => self.connection_error = error.message,
                    Ok(()) => {
                        self.run(|client| Message::Indices(client.indices()));
                        if !was_connected {
                            self.histories
                                .retain(|_, saved| !matches!(saved.state, Load::Failed(_)));
                        }
                        if self.checking_login {
                            let login = self.login;
                            self.run(move |client| Message::Me(login, client.me()));
                        }
                    }
                }
            }
            Message::Indices(Ok(indices)) => self.indices = indices,
            Message::History(symbol, reply) => {
                let Some(saved) = self.histories.get_mut(&symbol) else {
                    return;
                };
                saved.at = Instant::now();
                saved.updating = false;
                match reply {
                    Ok(loaded) => saved.state = Load::Ready(Arc::new(loaded)),
                    // Keep older prices if an update fails. Each panel shows the last day it used.
                    Err(_) if matches!(saved.state, Load::Ready(_)) => {}
                    Err(error) => saved.state = Load::Failed(error.message),
                }
            }
            Message::Skipped(symbol) => {
                self.histories.remove(&symbol);
            }
            Message::Me(login, reply) if login == self.login => match reply {
                Ok(user) => {
                    self.checking_login = false;
                    self.user = user;
                }
                // Keep the saved login if the connection failed. The next health check tries again.
                Err(error) => self.checking_login = error.status.is_none(),
            },
            Message::LoggedIn(login, reply) if login == self.login => {
                self.busy = false;
                match reply {
                    Ok((user, warning)) => {
                        self.user = Some(user);
                        self.checking_login = false;
                        self.welcome = Some(self.signing_up);
                        self.notice = warning.map(|text| Notice {
                            text,
                            problem: true,
                        });
                    }
                    Err(error) => {
                        // The login may have worked even if reading the account afterwards did not.
                        self.checking_login = self.client.has_session();
                        self.tell(error.message, true);
                    }
                }
            }
            Message::LoggedOut(warning) => {
                self.busy = false;
                let problem = warning.is_some();
                self.tell(warning.unwrap_or_else(|| "Logged out.".into()), problem);
            }
            Message::Account(login, reply) if login == self.login => {
                self.account_loading = false;
                // After an order, the time is cleared so an older reply cannot replace the new result.
                let current = self.account_at.is_some();
                match reply {
                    Ok(account) if current => {
                        self.account = Load::Ready(Arc::new(account));
                        self.account_error = None;
                    }
                    Ok(_) => {}
                    Err(error) => self.account_failed(error),
                }
            }
            Message::Ordered(login, reply) if login == self.login => {
                self.busy = false;
                self.account_at = None;
                match reply {
                    Ok(order) => {
                        self.pending_order = None;
                        self.orders_placed += 1;
                        let (text, problem) = describe(&order);
                        self.tell(text, problem);
                    }
                    Err(error) if error.status == Some(426) => self.tell(error.message, true),
                    Err(error) if error.order_outcome_unknown() => self.tell(
                        "We could not confirm the result. Review your orders or retry the same order.",
                        true,
                    ),
                    Err(error) => {
                        self.pending_order = None;
                        self.action_failed(error);
                    }
                }
            }
            Message::Cancelled(login, reply) if login == self.login => {
                self.busy = false;
                self.account_at = None;
                match reply {
                    Ok(()) => self.tell("Order cancelled.", false),
                    Err(error) => self.action_failed(error),
                }
            }
            Message::WatchChanged(login, reply) if login == self.login => {
                self.busy = false;
                self.account_at = None;
                match reply {
                    Ok(()) => self.tell("Watchlist updated.", false),
                    Err(error) => self.action_failed(error),
                }
            }
            Message::News(login, symbol, reply) if login == self.login => {
                self.news_off = matches!(&reply, Err(error) if error.status == Some(503));
                let state = match reply {
                    Ok(news) => Load::Ready(Arc::new(news)),
                    Err(error) => Load::Failed(error.message),
                };
                self.news.insert(
                    symbol,
                    SavedNews {
                        at: Instant::now(),
                        loading: false,
                        state,
                    },
                );
            }
            Message::Asked(login, symbol, reply) if login == self.login => {
                self.asking = false;
                self.ask_off = matches!(&reply, Err(error) if error.status == Some(503));
                if let Some(turn) = self
                    .asks
                    .get_mut(&symbol)
                    .and_then(|turns| turns.last_mut())
                {
                    turn.reply = Some(reply.map_err(|error| error.message));
                }
            }
            _ => {}
        }
    }

    /// Clears the account from the screen. Replies still on their way are ignored.
    fn leave_account(&mut self) {
        self.login += 1;
        self.user = None;
        self.checking_login = false;
        self.account = Load::Loading;
        self.account_error = None;
        self.account_at = None;
        self.account_loading = false;
        self.pending_order = None;
        self.news.clear();
        self.asks.clear();
        self.asking = false;
    }

    fn expired(&mut self) {
        self.leave_account();
        self.tell("Your login has expired. Please log in again.", true);
    }

    fn account_failed(&mut self, error: ApiError) {
        if error.status == Some(401) {
            self.expired();
        } else if matches!(self.account, Load::Ready(_)) {
            self.account_error = Some(error.message);
        } else {
            self.account = Load::Failed(error.message);
        }
    }

    fn action_failed(&mut self, error: ApiError) {
        if error.status == Some(401) {
            self.expired();
        } else {
            self.tell(error.message, true);
        }
    }

    /// Loads a stock's history on a worker thread. With `answering`, it first checks that KellyOS is answering.
    fn load(&mut self, symbol: &str, answering: Option<Arc<OnceLock<bool>>>) {
        self.next_version += 1;
        let (name, version) = (symbol.to_string(), self.next_version);
        self.run(move |client| {
            let ready =
                answering.is_none_or(|checked| *checked.get_or_init(|| client.health().is_ok()));
            if !ready {
                return Message::Skipped(name);
            }
            let reply = load_history(client, &name, version);
            Message::History(name, reply)
        });
        let saved = self.histories.entry(symbol.to_string());
        saved
            .and_modify(|saved| saved.updating = true)
            .or_insert(Saved {
                at: Instant::now(),
                updating: true,
                state: Load::Loading,
            });
    }

    /// Returns a stock's daily history, and starts loading it if needed.
    /// The server connection, for one-off work a panel runs on its own thread.
    pub fn client(&self) -> Arc<Client> {
        self.client.clone()
    }

    pub fn history(&mut self, symbol: &str) -> Load<Arc<Loaded>> {
        if self.connected != Some(true) && !self.histories.contains_key(symbol) {
            return Load::Loading;
        }
        let due = self
            .histories
            .get(symbol)
            .is_none_or(|saved| !saved.updating && saved.at.elapsed() >= KEEP_HISTORY);
        if due && self.connected == Some(true) {
            self.load(symbol, None);
        }
        self.histories
            .get(symbol)
            .map_or(Load::Loading, |saved| saved.state.clone())
    }

    /// Tries again for every history that could not be loaded.
    pub fn retry_histories(&mut self) {
        self.histories
            .retain(|_, saved| !matches!(saved.state, Load::Failed(_)));
    }

    /// Downloads everything again. Current numbers stay on screen until the new ones arrive.
    pub fn refresh_all(&mut self) {
        self.retry_histories();
        self.checked = None;
        self.account_at = None;
        let old = Instant::now().checked_sub(KEEP_HISTORY);
        for saved in self.histories.values_mut() {
            saved.at = old.unwrap_or(saved.at);
        }
    }

    pub fn refresh_account(&mut self) {
        if self.user.is_some() && !self.account_loading {
            self.account_loading = true;
            self.account_at = Some(Instant::now());
            let login = self.login;
            self.run(move |client| Message::Account(login, client.account()));
        }
    }

    pub fn log_in(&mut self, email: String, password: String, name: Option<String>) {
        if !self.busy {
            self.leave_account();
            self.busy = true;
            self.notice = None;
            self.signing_up = name.is_some();
            let login = self.login;
            self.run(move |client| {
                Message::LoggedIn(login, client.log_in(&email, &password, name))
            });
        }
    }

    pub fn log_out(&mut self) {
        if !self.busy {
            self.leave_account();
            self.busy = true;
            self.notice = None;
            self.run(|client| Message::LoggedOut(client.log_out()));
        }
    }

    pub fn place(&mut self, ticket: Ticket) {
        if !self.busy && self.user.is_some() {
            let request_id = match &self.pending_order {
                Some((pending, id)) if pending == &ticket => id.clone(),
                Some(_) => return,
                None => match order_request_id() {
                    Ok(id) => id,
                    Err(_) => {
                        self.tell("Could not prepare the order. Please try again.", true);
                        return;
                    }
                },
            };
            self.pending_order = Some((ticket.clone(), request_id.clone()));
            self.busy = true;
            self.notice = None;
            let login = self.login;
            self.run(move |client| Message::Ordered(login, client.place(&ticket, &request_id)));
        }
    }

    pub fn order_to_retry(&self) -> Option<&Ticket> {
        self.pending_order.as_ref().map(|(ticket, _)| ticket)
    }

    pub fn dismiss_order_retry(&mut self) {
        if !self.busy {
            self.pending_order = None;
            self.notice = None;
        }
    }

    pub fn cancel(&mut self, id: i64) {
        if !self.busy && self.user.is_some() {
            self.busy = true;
            self.notice = None;
            let login = self.login;
            self.run(move |client| Message::Cancelled(login, client.cancel(id)));
        }
    }

    /// Returns a stock's headlines, and starts loading them if needed. Needs a login.
    pub fn news(&mut self, symbol: &str) -> Load<Arc<NewsReply>> {
        if self.user.is_none() {
            return Load::Failed("Log in to see news.".into());
        }
        let due = self
            .news
            .get(symbol)
            .is_none_or(|saved| !saved.loading && saved.at.elapsed() >= KEEP_NEWS);
        if due && self.connected == Some(true) {
            let old = self.news.remove(symbol).map(|saved| saved.state);
            self.news.insert(
                symbol.to_string(),
                SavedNews {
                    at: Instant::now(),
                    loading: true,
                    state: old.unwrap_or(Load::Loading),
                },
            );
            let (login, name) = (self.login, symbol.to_string());
            self.run(move |client| {
                let reply = client.news(&name);
                Message::News(login, name, reply)
            });
        }
        self.news
            .get(symbol)
            .map_or(Load::Loading, |saved| saved.state.clone())
    }

    /// Sends a question to the side bot. One question at a time.
    pub fn ask(&mut self, symbol: &str, question: String) {
        let question = question.trim().to_string();
        if self.asking || self.user.is_none() || question.is_empty() {
            return;
        }
        self.asking = true;
        self.asks
            .entry(symbol.to_string())
            .or_default()
            .push(AskTurn {
                question: question.clone(),
                reply: None,
            });
        let (login, name) = (self.login, symbol.to_string());
        self.run(move |client| {
            let reply = client.ask(&name, &question);
            Message::Asked(login, name, reply)
        });
    }

    pub fn watch(&mut self, symbol: String, add: bool) {
        if !self.busy && self.user.is_some() {
            self.busy = true;
            let login = self.login;
            self.run(move |client| Message::WatchChanged(login, client.watch(&symbol, add)));
        }
    }
}

fn describe(order: &Order) -> (String, bool) {
    let what = format!("{} {} {}", order.side, order.qty, order.symbol);
    match (order.status.as_str(), order.fill_price) {
        ("FILLED", Some(price)) => (format!("Demo order filled: {what} at {price:.2}."), false),
        ("OPEN", _) => (format!("Demo order is open: {what}."), false),
        (status, _) => {
            let note = order.note.as_deref().unwrap_or("No reason given.");
            (
                format!("Demo order {}: {what}. {note}", status.to_lowercase()),
                true,
            )
        }
    }
}
