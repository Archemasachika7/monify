//! Which panels are open, and the file that remembers them.
use monify_engine::commands::parse_symbol;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

/// The panels in the native app. MON, MAP and DES need NSE data, which is turned off.
pub const PANELS: [(&str, &str, &str); 11] = [
    (
        "GP",
        "Price chart",
        "Daily candles with 20, 50 and 200-day averages",
    ),
    ("VOL", "Volatility", "Six estimators and a volatility cone"),
    (
        "DIST",
        "Tail risk",
        "Return shape, plus a VaR model tested on unseen days",
    ),
    (
        "MC",
        "Scenarios",
        "Up to 1,00,000 paths resampled from real trading days",
    ),
    (
        "PAIR",
        "Pairs",
        "Cointegration test, hedge ratio and spread z-score",
    ),
    (
        "CORR",
        "Correlation",
        "Clustered correlations across a market sample",
    ),
    (
        "MOOD",
        "Market mood",
        "Index trend, directness, daily range and fear gauge against the last year",
    ),
    (
        "SECT",
        "Sectors",
        "Sector indices against the main index over a day, week or month",
    ),
    (
        "OV",
        "Option value",
        "Black-Scholes price, Greeks and implied volatility",
    ),
    (
        "NEWS",
        "News",
        "Recent headlines for this stock from the server’s news service (off by default)",
    ),
    (
        "ASK",
        "Ask",
        "An AI helper that explains this stock’s chart and news. Never advice (off by default)",
    ),
];

pub fn is_panel(code: &str) -> bool {
    PANELS.iter().any(|panel| panel.0 == code)
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
pub struct Pane {
    pub code: String,
    pub symbol: String,
    /// The second ticker in a pair. Empty uses the default.
    pub peer: String,
    pub pinned: bool,
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
pub struct Workspace {
    pub layout: usize,
    pub focus: usize,
    pub panes: Vec<Pane>,
}

impl Default for Workspace {
    fn default() -> Self {
        let pane = |code: &str| Pane {
            code: code.into(),
            symbol: "RELIANCE.NS".into(),
            peer: String::new(),
            pinned: false,
        };
        Self {
            layout: 4,
            focus: 1,
            panes: vec![pane("CORR"), pane("GP"), pane("VOL"), pane("MC")],
        }
    }
}

impl Workspace {
    /// Reads a saved layout. Anything unexpected gives the default.
    pub fn read(text: &str) -> Self {
        let valid = |saved: &Self| {
            matches!(saved.layout, 1 | 2 | 4)
                && saved.focus < saved.layout
                && saved.panes.len() == 4
                && saved.panes.iter().all(|pane| {
                    let usable = |symbol: &str| parse_symbol(symbol).as_deref() == Some(symbol);
                    is_panel(&pane.code)
                        && usable(&pane.symbol)
                        && (pane.peer.is_empty() || usable(&pane.peer))
                })
        };
        serde_json::from_str(text)
            .ok()
            .filter(valid)
            .unwrap_or_default()
    }

    pub fn load() -> Self {
        file()
            .and_then(|path| fs::read_to_string(path).ok())
            .map_or_else(Self::default, |text| Self::read(&text))
    }

    /// Saves to a second file first, so closing the app halfway through cannot damage the saved layout.
    pub fn save(&self) {
        let Some(path) = file() else { return };
        let temporary = path.with_extension("tmp");
        let saved = path
            .parent()
            .map_or(Ok(()), fs::create_dir_all)
            .and_then(|()| {
                fs::write(
                    &temporary,
                    serde_json::to_vec(self).map_err(std::io::Error::other)?,
                )
            })
            .and_then(|()| fs::rename(&temporary, &path));
        if let Err(error) = saved {
            eprintln!("The layout could not be saved: {error}");
        }
    }

    /// Changes the active pane. A new ticker also changes every pane that is not pinned.
    pub fn apply(&mut self, code: Option<&str>, symbol: Option<&str>, peer: Option<&str>) {
        for (index, pane) in self.panes.iter_mut().enumerate() {
            let focused = index == self.focus;
            if focused && let Some(code) = code {
                pane.code = code.into();
            }
            if let Some(symbol) = symbol
                && (focused || !pane.pinned)
                && pane.symbol != symbol
            {
                pane.symbol = symbol.into();
                // The second ticker was chosen for the old stock.
                pane.peer.clear();
            }
            if focused && let Some(peer) = peer {
                pane.peer = peer.into();
            }
        }
    }

    pub fn set_layout(&mut self, panes: usize) {
        self.layout = panes;
        self.focus = self.focus.min(panes - 1);
    }
}

fn file() -> Option<PathBuf> {
    Some(crate::platform::data_dir()?.join("native-desk.json"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_ticker_moves_panes_that_are_not_pinned() {
        let mut desk = Workspace::default();
        desk.panes[2].peer = "INFY.NS".into();
        desk.panes[3].pinned = true;
        desk.apply(Some("DIST"), Some("TCS.NS"), None);
        let symbols: Vec<&str> = desk.panes.iter().map(|pane| pane.symbol.as_str()).collect();
        let codes: Vec<&str> = desk.panes.iter().map(|pane| pane.code.as_str()).collect();
        assert_eq!(symbols, ["TCS.NS", "TCS.NS", "TCS.NS", "RELIANCE.NS"]);
        assert_eq!(codes, ["CORR", "DIST", "VOL", "MC"]);
        assert_eq!(desk.panes[2].peer, "");

        // A command typed for a pinned pane still changes it.
        desk.focus = 3;
        desk.apply(None, Some("SBIN.NS"), None);
        assert_eq!(desk.panes[3].symbol, "SBIN.NS");
    }

    #[test]
    fn saved_layouts_are_checked() {
        let desk = Workspace {
            layout: 2,
            focus: 0,
            ..Default::default()
        };
        let text = serde_json::to_string(&desk).unwrap();
        assert_eq!(Workspace::read(&text), desk);
        for (from, to) in [
            ("\"layout\":2", "\"layout\":3"),
            ("\"focus\":0", "\"focus\":2"),
            ("\"MC\"", "\"MON\""),
            ("RELIANCE.NS", "<b>"),
            ("\"peer\":\"\"", "\"peer\":\"aapl\""),
            ("{", "["),
        ] {
            assert!(text.contains(from));
            assert_eq!(
                Workspace::read(&text.replace(from, to)),
                Workspace::default(),
                "{to}"
            );
        }
    }
}
