//! The Desk's commands, ported from `src/lib/desk.ts`.

pub const INDIA: [&str; 12] = [
    "RELIANCE.NS",
    "TCS.NS",
    "HDFCBANK.NS",
    "INFY.NS",
    "ICICIBANK.NS",
    "SBIN.NS",
    "LT.NS",
    "BHARTIARTL.NS",
    "SUNPHARMA.NS",
    "HINDUNILVR.NS",
    "NIFTYBEES.NS",
    "GOLDBEES.NS",
];
pub const US: [&str; 12] = [
    "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "JPM", "XOM", "UNH", "SPY", "QQQ", "GLD",
];

const PANELS: [&str; 10] = [
    "MON", "MAP", "GP", "DES", "VOL", "DIST", "MC", "PAIR", "CORR", "OV",
];
const LINKS: [&str; 7] = ["SCAN", "COMP", "RISK", "LAB", "NOTE", "EVT", "TRADE"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Market {
    India,
    Us,
}

pub fn market_of(symbol: &str) -> Market {
    let indian = symbol.ends_with(".NS") || symbol.ends_with(".BO");
    let index = symbol.starts_with("^CNX")
        || ["^NSEI", "^NSEBANK", "^BSESN", "^INDIAVIX"].contains(&symbol);
    if indian || index {
        Market::India
    } else {
        Market::Us
    }
}

/// The ticker without its exchange.
pub fn short(symbol: &str) -> &str {
    symbol
        .strip_suffix(".NS")
        .or_else(|| symbol.strip_suffix(".BO"))
        .unwrap_or(symbol)
}

/// Returns the ticker in capitals, or nothing if KellyOS does not support it.
pub fn parse_symbol(value: &str) -> Option<String> {
    let symbol = value.trim().to_ascii_uppercase();
    let letters = |text: &str, most: usize| {
        (1..=most).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_uppercase())
    };
    let valid = if let Some(index) = symbol.strip_prefix('^') {
        (1..=12).contains(&index.len())
            && index
                .bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
    } else if let Some(name) = symbol
        .strip_suffix(".NS")
        .or_else(|| symbol.strip_suffix(".BO"))
    {
        (1..=20).contains(&name.len())
            && name
                .bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'&' || b == b'-')
    } else if let Some((name, class)) = symbol.split_once('-') {
        letters(name, 6) && letters(class, 1)
    } else if let Some((name, class)) = symbol.split_once('.') {
        letters(name, 6) && (class == "A" || class == "B")
    } else {
        letters(&symbol, 6)
    };
    valid.then_some(symbol)
}

/// TCS becomes TCS.NS unless it is marked US or is in the US sample list.
pub fn resolve_ticker(token: &str, market: Option<Market>) -> Option<String> {
    let raw = token.to_ascii_uppercase();
    let alias = match raw.as_str() {
        "NIFTY" | "NIFTY50" => "^NSEI",
        "BANKNIFTY" => "^NSEBANK",
        "SENSEX" => "^BSESN",
        "SPX" => "^GSPC",
        "NASDAQ" => "^IXIC",
        _ => "",
    };
    if !alias.is_empty() {
        return Some(alias.into());
    }
    let complete = raw.starts_with('^') || raw.ends_with(".NS") || raw.ends_with(".BO");
    let us = market == Some(Market::Us) || (market.is_none() && US.contains(&raw.as_str()));
    if complete || us {
        parse_symbol(&raw)
    } else {
        parse_symbol(&format!("{raw}.NS"))
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Command {
    Panel {
        code: Option<&'static str>,
        symbol: Option<String>,
        peer: Option<String>,
    },
    Link {
        code: &'static str,
        symbol: Option<String>,
    },
    Layout(usize),
    Help,
}

/// Reads `[ticker [IN|US]] [peer [IN|US]] [code]`. The code can come first or last.
/// An error is a message to show the user.
pub fn parse_command(input: &str) -> Result<Command, String> {
    let text = input.to_ascii_uppercase();
    let mut tokens: Vec<&str> = text.split_whitespace().collect();
    match tokens.as_slice() {
        [] => return Err("Type a ticker, a code, or both. For example: TCS VOL.".into()),
        ["HELP" | "?"] => return Ok(Command::Help),
        ["LAYOUT", rest @ ..] => {
            // Numbers such as "01" also work, as they do on the website.
            let panes = match rest {
                [count] => count.parse().unwrap_or(0.0),
                _ => 0.0,
            };
            return [1, 2, 4]
                .into_iter()
                .find(|count| *count as f64 == panes)
                .map(Command::Layout)
                .ok_or_else(|| "Use LAYOUT 1, LAYOUT 2 or LAYOUT 4.".into());
        }
        _ => {}
    }

    let known = |token: &str| {
        PANELS
            .iter()
            .chain(&LINKS)
            .copied()
            .find(|code| *code == token)
    };
    let mut code = tokens.last().and_then(|token| known(token));
    if code.is_some() {
        tokens.pop();
    } else {
        code = known(tokens[0]);
        if code.is_some() {
            tokens.remove(0);
        }
    }

    let mut symbols = Vec::new();
    let mut rest = tokens.into_iter().peekable();
    while let Some(token) = rest.next() {
        let market = match rest.peek() {
            Some(&"IN") => Some(Market::India),
            Some(&"US") => Some(Market::Us),
            _ => None,
        };
        let Some(symbol) = resolve_ticker(token, market) else {
            let shown: String = token.chars().take(24).collect();
            return Err(format!(
                "{shown} is not a ticker or code. Type HELP to see every code."
            ));
        };
        symbols.push(symbol);
        if market.is_some() {
            rest.next();
        }
    }
    if symbols.len() > 2 {
        return Err("Use one ticker, or two with PAIR.".into());
    }
    if symbols.len() == 2 && code != Some("PAIR") {
        return Err("Two tickers work with PAIR. For example: HDFCBANK ICICIBANK PAIR.".into());
    }
    if symbols.len() == 2 && symbols[0] == symbols[1] {
        return Err("Choose two different tickers.".into());
    }

    let mut symbols = symbols.into_iter();
    let (symbol, peer) = (symbols.next(), symbols.next());
    Ok(match code {
        Some(code) if LINKS.contains(&code) => Command::Link { code, symbol },
        _ => Command::Panel { code, symbol, peer },
    })
}

/// The second ticker to use in a pair when the user has not chosen one.
pub fn default_peer(symbol: &str) -> &'static str {
    match symbol {
        "HDFCBANK.NS" => "ICICIBANK.NS",
        "ICICIBANK.NS" => "HDFCBANK.NS",
        "TCS.NS" => "INFY.NS",
        "INFY.NS" => "TCS.NS",
        "AAPL" => "MSFT",
        "MSFT" => "AAPL",
        "GOOGL" => "META",
        "META" => "GOOGL",
        "^NSEI" => "^NSEBANK",
        "^NSEBANK" | "^BSESN" => "^NSEI",
        "SPY" => "QQQ",
        _ if symbol.ends_with(".NS") || symbol.ends_with(".BO") => "^NSEI",
        _ => "SPY",
    }
}
