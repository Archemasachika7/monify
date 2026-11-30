use std::collections::HashMap;
use std::fmt;

/// A trading day, stored as the number YYYYMMDD so that days sort and compare quickly.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Day(u32);

impl Day {
    /// Reads `YYYY-MM-DD`. Returns nothing for a date that does not exist.
    pub fn parse(text: &str) -> Option<Self> {
        let bytes = text.as_bytes();
        if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
            return None;
        }
        let number = |part: &[u8]| {
            part.iter().try_fold(0u32, |total, digit| {
                digit
                    .is_ascii_digit()
                    .then(|| total * 10 + u32::from(digit - b'0'))
            })
        };
        let (year, month, day) = (
            number(&bytes[..4])?,
            number(&bytes[5..7])?,
            number(&bytes[8..])?,
        );
        let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
        let last = match month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 => 28 + u32::from(leap),
            _ => return None,
        };
        (1..=last)
            .contains(&day)
            .then_some(Self(year * 10_000 + month * 100 + day))
    }

    /// The day as the number YYYYMMDD.
    pub fn number(self) -> u32 {
        self.0
    }
}

impl fmt::Display for Day {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "{:04}-{:02}-{:02}",
            self.0 / 10_000,
            self.0 / 100 % 100,
            self.0 % 100
        )
    }
}

/// One completed trading day.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bar {
    pub day: Day,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

impl Bar {
    /// Every price must be a positive number, because the models take logarithms.
    pub fn has_valid_prices(&self) -> bool {
        [self.open, self.high, self.low, self.close]
            .iter()
            .all(|price| price.is_finite() && *price > 0.0)
    }
}

/// Daily bars for one symbol, oldest first, with one bar for each day.
#[derive(Clone, Debug, PartialEq)]
pub struct History {
    pub symbol: String,
    pub bars: Vec<Bar>,
}

pub fn log_returns(bars: &[Bar]) -> Vec<f64> {
    bars.windows(2)
        .map(|pair| (pair[1].close / pair[0].close).ln())
        .collect()
}

/// Days that every history has. `closes` and `returns` hold one list for each history.
#[derive(Clone, Debug, PartialEq)]
pub struct Aligned {
    pub days: Vec<Day>,
    pub closes: Vec<Vec<f64>>,
    pub returns: Vec<Vec<f64>>,
}

/// Keeps the last `limit + 1` shared days. A return is used only when its two days are next to each other
/// in every history, so a missing day never turns into a longer return.
pub fn align(histories: &[&History], limit: usize) -> Option<Aligned> {
    let first = histories.first()?;
    if !histories
        .iter()
        .all(|history| history.bars.iter().all(Bar::has_valid_prices))
    {
        return None;
    }
    let maps: Vec<HashMap<Day, usize>> = histories
        .iter()
        .map(|history| {
            history
                .bars
                .iter()
                .enumerate()
                .map(|(index, bar)| (bar.day, index))
                .collect()
        })
        .collect();
    let mut rows: Vec<(Day, Vec<usize>)> = first
        .bars
        .iter()
        .filter_map(|bar| {
            let indexes: Option<Vec<usize>> =
                maps.iter().map(|map| map.get(&bar.day).copied()).collect();
            Some((bar.day, indexes?))
        })
        .collect();
    rows.drain(..rows.len().saturating_sub(limit.saturating_add(1)));

    let closes: Vec<Vec<f64>> = histories
        .iter()
        .enumerate()
        .map(|(asset, history)| {
            rows.iter()
                .map(|(_, indexes)| history.bars[indexes[asset]].close)
                .collect()
        })
        .collect();
    let next_to_each_other: Vec<usize> = (1..rows.len())
        .filter(|&row| {
            rows[row]
                .1
                .iter()
                .zip(&rows[row - 1].1)
                .all(|(now, before)| *now == before + 1)
        })
        .collect();
    let returns = closes
        .iter()
        .map(|series| {
            next_to_each_other
                .iter()
                .map(|&row| series[row] / series[row - 1] - 1.0)
                .collect()
        })
        .collect();
    Some(Aligned {
        days: rows.into_iter().map(|(day, _)| day).collect(),
        closes,
        returns,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn history(days: &[(&str, f64)]) -> History {
        let bars = days
            .iter()
            .map(|&(day, price)| Bar {
                day: Day::parse(day).unwrap(),
                open: price,
                high: price,
                low: price,
                close: price,
                volume: 1.0,
            })
            .collect();
        History {
            symbol: "TEST".into(),
            bars,
        }
    }

    #[test]
    fn reads_only_real_dates() {
        assert_eq!(Day::parse("2024-02-29").unwrap().to_string(), "2024-02-29");
        for bad in [
            "2023-02-29",
            "2100-02-29",
            "2024-13-01",
            "2024-00-01",
            "2024-01-00",
            "2024-1-01",
            "2024-01-+1",
            "",
            "₹₹₹1",
        ] {
            assert_eq!(Day::parse(bad), None, "{bad}");
        }
    }

    #[test]
    fn a_missing_day_breaks_the_return() {
        let full = history(&[
            ("2024-01-01", 10.0),
            ("2024-01-02", 11.0),
            ("2024-01-03", 12.0),
            ("2024-01-04", 18.0),
        ]);
        let gap = history(&[
            ("2024-01-01", 20.0),
            ("2024-01-03", 30.0),
            ("2024-01-04", 45.0),
        ]);
        let found = align(&[&full, &gap], 10).unwrap();
        assert_eq!(found.days.len(), 3);
        assert_eq!(found.returns, vec![vec![0.5], vec![0.5]]);
    }

    #[test]
    fn refuses_prices_that_are_not_usable() {
        for bad in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert!(
                align(
                    &[&history(&[("2024-01-01", 10.0), ("2024-01-02", bad)])],
                    10
                )
                .is_none()
            );
        }
        assert!(align(&[], 10).is_none());
    }
}
