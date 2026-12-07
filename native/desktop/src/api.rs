//! Connects to KellyOS on this PC. These calls wait for a reply, so they run on worker threads.
use crate::platform::session;
use monify_engine::sessions::TimedBar;
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use ureq::http::Response;
use ureq::{Agent, Body};

const DEFAULT_SERVER: &str = "http://127.0.0.1:8793";
const COOKIE: &str = "monify_session";
const LARGEST_REPLY: u64 = 8 * 1024 * 1024;

/// Only KellyOS on this PC is allowed, because the connection is not encrypted.
pub fn server_address(setting: Option<&str>) -> Option<String> {
    let address = setting.unwrap_or(DEFAULT_SERVER);
    let port = address.strip_prefix("http://127.0.0.1:")?;
    let valid =
        port.bytes().all(|b| b.is_ascii_digit()) && port.parse::<u16>().is_ok_and(|port| port > 0);
    valid.then(|| address.to_string())
}

#[derive(Clone, Debug)]
pub struct ApiError {
    pub message: String,
    /// Missing when no complete reply arrived.
    pub status: Option<u16>,
}

impl ApiError {
    fn new(message: impl Into<String>, status: Option<u16>) -> Self {
        Self {
            message: message.into(),
            status,
        }
    }

    pub fn order_outcome_unknown(&self) -> bool {
        self.status
            .is_none_or(|status| status >= 500 || status == 408)
    }
}

pub type Reply<T> = Result<T, ApiError>;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Health {
    ok: bool,
    db: String,
    #[serde(default)]
    order_request_ids: bool,
}

#[derive(Clone, Debug, Deserialize)]
pub struct User {
    pub name: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Quote {
    pub price: f64,
    pub change_pct: f64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct IndexItem {
    pub symbol: String,
    pub label: String,
    pub quote: Option<Quote>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct WatchItem {
    pub symbol: String,
    pub quote: Option<Quote>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Fund {
    pub currency: String,
    pub cash: f64,
    pub net_worth: f64,
    pub total_pnl: f64,
    pub day_change: f64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Holding {
    pub symbol: String,
    pub currency: String,
    pub qty: f64,
    pub avg_price: f64,
    pub ltp: f64,
    pub current: f64,
    pub pnl: f64,
    #[serde(rename = "pnlPct")]
    pub pnl_pct: f64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Portfolio {
    pub funds: Vec<Fund>,
    pub holdings: Vec<Holding>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Order {
    pub id: i64,
    pub symbol: String,
    pub currency: String,
    pub side: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub qty: f64,
    pub limit_price: Option<f64>,
    pub status: String,
    pub fill_price: Option<f64>,
    pub note: Option<String>,
    pub created_at: String,
}

#[derive(Clone, Debug)]
pub struct Account {
    pub portfolio: Portfolio,
    pub orders: Vec<Order>,
    pub watchlist: Vec<WatchItem>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ticket {
    pub symbol: String,
    pub buy: bool,
    pub qty: u32,
    /// A market order has no limit price.
    pub limit: Option<f64>,
}

pub fn order_request_id() -> Result<String, getrandom::Error> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes)?;
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let value = u128::from_be_bytes(bytes);
    Ok(format!(
        "{:08x}-{:04x}-{:04x}-{:04x}-{:012x}",
        value >> 96,
        (value >> 80) & 0xffff,
        (value >> 64) & 0xffff,
        (value >> 48) & 0xffff,
        value & 0xffff_ffff_ffff,
    ))
}

pub struct Chart {
    pub bars: Vec<TimedBar>,
    pub source: Option<String>,
}

#[derive(Deserialize)]
struct ChartReply {
    bars: Vec<RawBar>,
    source: Option<String>,
}

#[derive(Deserialize)]
struct RawBar {
    time: f64,
    open: f64,
    high: f64,
    low: f64,
    close: f64,
    volume: Option<f64>,
}

/// Session tokens are 32 random bytes in base64url. Checking the form keeps other text out of the cookie header.
fn is_token(text: &str) -> bool {
    text.len() == 43
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn token_in_cookie(header: &str) -> Option<String> {
    let value = header
        .split(';')
        .next()?
        .trim()
        .strip_prefix(COOKIE)?
        .strip_prefix('=')?;
    is_token(value).then(|| value.to_string())
}

pub struct Client {
    agent: Agent,
    server: String,
    session: Mutex<Option<String>>,
}

impl Client {
    pub fn new(server: String) -> Self {
        let config = Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(30)))
            // Never send a login through a proxy or to another address.
            .proxy(None)
            .max_redirects(0)
            .max_redirects_will_error(false)
            .http_status_as_error(false)
            .user_agent("KellyOS native app")
            .build();
        let saved = session::get(&server);
        let session = Mutex::new(saved.filter(|token| is_token(token)));
        Self {
            agent: Agent::new_with_config(config),
            server,
            session,
        }
    }

    pub fn server(&self) -> &str {
        &self.server
    }

    fn lock(&self) -> MutexGuard<'_, Option<String>> {
        self.session.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn has_session(&self) -> bool {
        self.lock().is_some()
    }

    /// Forgets this session, unless the user has logged in again since it was used.
    fn forget(&self, used: &str) {
        let mut session = self.lock();
        if session.as_deref() == Some(used) {
            *session = None;
            // An expired token cannot log anyone in, so failing to remove it is harmless.
            let _ = session::remove(&self.server);
        }
    }

    fn no_reply(error: ureq::Error) -> ApiError {
        let message = match error {
            ureq::Error::Timeout(_) => "KellyOS took too long to reply.",
            _ => "Could not connect to KellyOS on this PC.",
        };
        ApiError::new(message, None)
    }

    fn read<T: DeserializeOwned>(mut response: Response<Body>) -> Reply<T> {
        let status = response.status();
        let bytes = response
            .body_mut()
            .with_config()
            .limit(LARGEST_REPLY)
            .read_to_vec()
            .map_err(|_| ApiError::new("KellyOS's reply could not be read.", None))?;
        if status.is_success() {
            return serde_json::from_slice(&bytes).map_err(|_| {
                ApiError::new("KellyOS sent a reply this app does not understand.", None)
            });
        }
        let message = serde_json::from_slice::<Value>(&bytes)
            .ok()
            .and_then(|value| value.get("error")?.as_str().map(str::to_string))
            .unwrap_or_else(|| format!("KellyOS could not do that (error {}).", status.as_u16()));
        Err(ApiError::new(message, Some(status.as_u16())))
    }

    fn get<T: DeserializeOwned>(&self, path: &str, query: &[(&str, &str)]) -> Reply<T> {
        let mut request = self.agent.get(format!("{}/api{path}", self.server));
        for (name, value) in query {
            request = request.query(*name, *value);
        }
        Self::read(request.call().map_err(Self::no_reply)?)
    }

    /// Makes a request that needs a login. `None` means GET, and `Some` means POST with this data.
    fn private<T: DeserializeOwned>(
        &self,
        path: &str,
        data: Option<&Value>,
        delete: bool,
    ) -> Reply<T> {
        let Some(token) = self.lock().clone() else {
            return Err(ApiError::new("Please log in.", Some(401)));
        };
        let url = format!("{}/api{path}", self.server);
        let cookie = format!("{COOKIE}={token}");
        let response = match data {
            Some(data) => self
                .agent
                .post(url)
                .header("Cookie", cookie)
                .send_json(data),
            None if delete => self.agent.delete(url).header("Cookie", cookie).call(),
            None => self.agent.get(url).header("Cookie", cookie).call(),
        };
        let reply = Self::read(response.map_err(Self::no_reply)?);
        if matches!(&reply, Err(error) if error.status == Some(401)) {
            self.forget(&token);
        }
        reply
    }

    /// Checks that KellyOS is answering, not just that some program is using the port.
    pub fn health(&self) -> Reply<()> {
        self.health_status().map(|_| ())
    }

    fn health_status(&self) -> Reply<Health> {
        match self.get::<Health>("/health", &[]) {
            Ok(health) if health.ok && !health.db.is_empty() => Ok(health),
            Ok(_) => Err(ApiError::new(
                "Another program is using KellyOS's port.",
                None,
            )),
            Err(error) => Err(error),
        }
    }

    /// Checks the saved login. Returns nothing if there is none or it has expired.
    pub fn me(&self) -> Reply<Option<User>> {
        #[derive(Deserialize)]
        struct Me {
            user: Option<User>,
        }
        let Some(token) = self.lock().clone() else {
            return Ok(None);
        };
        self.health()?;
        let found = self.private::<Me>("/me", None, false)?.user;
        if found.is_none() {
            self.forget(&token);
        }
        Ok(found)
    }

    /// Logs in. The second value is a warning if Windows could not save the login.
    pub fn log_in(
        &self,
        email: &str,
        password: &str,
        name: Option<String>,
    ) -> Reply<(User, Option<String>)> {
        self.health()?;
        let (route, data) = match name {
            Some(name) => (
                "signup",
                json!({ "name": name, "email": email, "password": password }),
            ),
            None => ("login", json!({ "email": email, "password": password })),
        };
        let url = format!("{}/api/auth/{route}", self.server);
        let response = self
            .agent
            .post(url)
            .send_json(&data)
            .map_err(Self::no_reply)?;
        let cookies = response.headers().get_all("set-cookie");
        let token = cookies
            .iter()
            .find_map(|header| token_in_cookie(header.to_str().ok()?));
        Self::read::<Value>(response)?;
        let token = token
            .ok_or_else(|| ApiError::new("KellyOS did not send a login this app can use.", None))?;
        let saved = {
            let mut session = self.lock();
            *session = Some(token.clone());
            session::set(&self.server, &token)
        };
        let warning = (!saved).then(|| {
            format!("Logged in, but {} could not save your login. You will need to log in again next time.", session::WHERE)
        });
        let user = self
            .me()?
            .ok_or_else(|| ApiError::new("Please log in again.", Some(401)))?;
        Ok((user, warning))
    }

    /// Logs out here and on the server. Returns a warning if either step failed.
    pub fn log_out(&self) -> Option<String> {
        let token = self.lock().clone()?;
        let ended = self.private::<Value>("/auth/logout", Some(&json!({})), false);
        let mut session = self.lock();
        if session.as_deref() == Some(token.as_str()) {
            *session = None;
        }
        let removed = session::remove(&self.server);
        match (ended.is_ok(), removed) {
            (true, _) => None,
            (false, true) => Some(
                "Logged out on this device, but KellyOS could not end the session. It expires within 30 days.".into(),
            ),
            (false, false) => Some(
                format!("KellyOS could not end the session, and the saved login could not be removed from {}.", session::WHERE),
            ),
        }
    }

    pub fn indices(&self) -> Reply<Vec<IndexItem>> {
        #[derive(Deserialize)]
        struct Indices {
            indices: Vec<IndexItem>,
        }
        Ok(self.get::<Indices>("/indices", &[])?.indices)
    }

    pub fn chart(&self, symbol: &str) -> Reply<Chart> {
        self.chart_range(symbol, "2Y")
    }

    /// Daily bars over a server range such as "2Y" or "5YD" (five years of daily bars, for the forecast).
    pub fn chart_range(&self, symbol: &str, range: &str) -> Reply<Chart> {
        let reply: ChartReply = self.get("/chart", &[("symbol", symbol), ("range", range)])?;
        let bars = reply.bars.into_iter().map(|bar| TimedBar {
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            volume: bar.volume.unwrap_or(0.0),
        });
        Ok(Chart {
            bars: bars.collect(),
            source: reply.source,
        })
    }

    pub fn account(&self) -> Reply<Account> {
        #[derive(Deserialize)]
        struct Orders {
            orders: Vec<Order>,
        }
        #[derive(Deserialize)]
        struct Watchlist {
            items: Vec<WatchItem>,
        }
        Ok(Account {
            portfolio: self.private("/portfolio", None, false)?,
            orders: self.private::<Orders>("/orders", None, false)?.orders,
            watchlist: self.private::<Watchlist>("/watchlist", None, false)?.items,
        })
    }

    pub fn watch(&self, symbol: &str, add: bool) -> Reply<()> {
        self.health()?;
        if add {
            self.private::<Value>("/watchlist", Some(&json!({ "symbol": symbol })), false)?;
        } else {
            self.private::<Value>(&format!("/watchlist/{symbol}"), None, true)?;
        }
        Ok(())
    }

    /// Sends the exact order that the user confirmed.
    pub fn place(&self, ticket: &Ticket, request_id: &str) -> Reply<Order> {
        if !self.health_status()?.order_request_ids {
            return Err(ApiError::new(
                "Update the KellyOS server before placing demo orders from this version.",
                Some(426),
            ));
        }
        #[derive(Deserialize)]
        struct Placed {
            order: Order,
        }
        let data = json!({
            "symbol": ticket.symbol,
            "side": if ticket.buy { "BUY" } else { "SELL" },
            "type": if ticket.limit.is_some() { "LIMIT" } else { "MARKET" },
            "qty": ticket.qty,
            "limitPrice": ticket.limit,
            "source": "manual",
            "clientId": request_id,
        });
        self.private::<Placed>("/orders", Some(&data), false)
            .map(|placed| placed.order)
    }

    pub fn cancel(&self, id: i64) -> Reply<()> {
        self.private::<Value>(&format!("/orders/{id}"), None, true)
            .map(|_| ())
    }

    /// Recent headlines for one stock. 503 means the server has news turned off.
    pub fn news(&self, symbol: &str) -> Reply<NewsReply> {
        self.private(&format!("/news?symbol={}", encode(symbol)), None, false)
    }

    /// Asks the side bot about one stock. It is only sent public facts, never the account.
    pub fn ask(&self, symbol: &str, question: &str) -> Reply<AssistantReply> {
        self.private(
            "/assistant",
            Some(&json!({ "symbol": symbol, "question": question })),
            false,
        )
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct Headline {
    pub title: String,
    pub source: String,
    pub at: String,
    pub url: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct NewsReply {
    pub provider: String,
    pub items: Vec<Headline>,
    pub note: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct AssistantReply {
    pub answer: String,
    pub footer: String,
}

/// Percent-encodes a ticker for a query string. Tickers may hold `^`, `&` and `=`.
fn encode(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'.' | b'-' | b'_' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tickers_are_encoded_for_query_strings() {
        assert_eq!(encode("^NSEI"), "%5ENSEI");
        assert_eq!(encode("M&M.NS"), "M%26M.NS");
        assert_eq!(encode("EURUSD=X"), "EURUSD%3DX");
    }

    #[test]
    fn order_request_ids_are_distinct_version_four_uuids() {
        let id = order_request_id().unwrap();
        assert_ne!(id, order_request_id().unwrap());
        assert_eq!(
            id.split('-').map(str::len).collect::<Vec<_>>(),
            [8, 4, 4, 4, 12]
        );
        assert_eq!(id.as_bytes()[14], b'4');
        assert!(b"89ab".contains(&id.as_bytes()[19]));
    }

    #[test]
    fn older_servers_do_not_advertise_order_retries() {
        let old: Health = serde_json::from_str(r#"{"ok":true,"db":"pglite"}"#).unwrap();
        let new: Health =
            serde_json::from_str(r#"{"ok":true,"db":"pglite","orderRequestIds":true}"#).unwrap();
        assert!(!old.order_request_ids);
        assert!(new.order_request_ids);
    }

    #[test]
    fn only_this_pc_is_allowed() {
        assert_eq!(server_address(None).as_deref(), Some(DEFAULT_SERVER));
        assert!(server_address(Some("http://127.0.0.1:8796")).is_some());
        for bad in [
            "",
            "http://127.0.0.1",
            "http://127.0.0.1:",
            "http://127.0.0.1:0",
            "http://127.0.0.1:+80",
            "http://127.0.0.1:99999",
            "http://127.0.0.1:80@example.com",
            "http://127.0.0.1:80/path",
            "http://127.0.0.1.example.com:80",
            "http://localhost:8793",
            "https://127.0.0.1:8793",
            "http://192.168.1.5:8793",
        ] {
            assert_eq!(server_address(Some(bad)), None, "{bad}");
        }
    }

    #[test]
    fn reads_only_a_valid_session_cookie() {
        let token = "Ab3-_".repeat(8) + "xyz";
        let header = format!("monify_session={token}; Path=/; HttpOnly; SameSite=Lax");
        assert_eq!(token_in_cookie(&header), Some(token.clone()));
        for bad in [
            format!("other={token}"),
            format!("monify_session_old={token}"),
            format!("monify_session={token}x"),
            "monify_session=".into(),
            format!("monify_session={}\r\nX: 1", &token[..36]),
        ] {
            assert_eq!(token_in_cookie(&bad), None, "{bad}");
        }
    }
}
