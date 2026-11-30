//! Turns price data into completed trading days, using each exchange's own dates.
use crate::commands::Market;
use crate::data::{Bar, Day};
use std::collections::HashMap;

const DAY: i64 = 86_400;
/// The last second of the year 9999.
const LAST_SECOND: f64 = 253_402_300_799.0;

/// A price bar as the server sends it. `time` is in UTC seconds.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TimedBar {
    pub time: f64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

/// Year, month and day for a number of days since 1 January 1970 (Howard Hinnant's method).
fn date(days: i64) -> (i64, i64, i64) {
    let shifted = days + 719_468;
    let era = shifted.div_euclid(146_097);
    let day_of_era = shifted.rem_euclid(146_097);
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted_month = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * shifted_month + 2) / 5 + 1;
    let month = if shifted_month < 10 {
        shifted_month + 3
    } else {
        shifted_month - 9
    };
    (year_of_era + era * 400 + i64::from(month <= 2), month, day)
}

/// Hours from UTC in New York, using the US rules since 2007. Clocks go forward on the second Sunday
/// of March at 07:00 UTC, and back on the first Sunday of November at 06:00 UTC.
fn new_york_hours(time: i64) -> i64 {
    let days = time.div_euclid(DAY);
    let hour = time.rem_euclid(DAY) / 3_600;
    let (_, month, day) = date(days);
    // 1 January 1970 was a Thursday. Sunday is 0.
    let weekday = (days + 4).rem_euclid(7);
    let last_sunday = day - weekday;
    let summer = match month {
        4..=10 => true,
        3 => last_sunday > 14 || (last_sunday >= 8 && (weekday > 0 || hour >= 7)),
        11 => last_sunday < 1 || (weekday == 0 && day <= 7 && hour < 6),
        _ => false,
    };
    if summer { -4 } else { -5 }
}

/// The date on the exchange at this time.
pub fn exchange_day(time: f64, market: Market) -> Option<Day> {
    if !(time > 0.0 && time <= LAST_SECOND) {
        return None;
    }
    let seconds = time.floor() as i64;
    let offset = match market {
        Market::India => 19_800,
        Market::Us => new_york_hours(seconds) * 3_600,
    };
    let (year, month, day) = date((seconds + offset).div_euclid(DAY));
    Day::parse(&format!("{year:04}-{month:02}-{day:02}"))
}

/// Keeps one bar for each day before today, oldest first. The latest bar wins. Bars with unusable prices are
/// left out. `now` is in UTC seconds.
pub fn completed_bars(bars: &[TimedBar], market: Market, now: f64) -> Vec<Bar> {
    let Some(today) = exchange_day(now, market) else {
        return Vec::new();
    };
    let mut by_day: HashMap<Day, (f64, Bar)> = HashMap::new();
    for raw in bars {
        let Some(day) = exchange_day(raw.time, market).filter(|day| *day < today) else {
            continue;
        };
        let TimedBar {
            time,
            open,
            high,
            low,
            close,
            volume,
        } = *raw;
        let bar = Bar {
            day,
            open,
            high,
            low,
            close,
            volume,
        };
        if bar.has_valid_prices() && by_day.get(&day).is_none_or(|(earlier, _)| *earlier < time) {
            by_day.insert(day, (time, bar));
        }
    }
    let mut found: Vec<(f64, Bar)> = by_day.into_values().collect();
    found.sort_by(|a, b| a.0.total_cmp(&b.0));
    found.into_iter().map(|(_, bar)| bar).collect()
}
