//! Market mood: is the index trending, how directly is it moving, and how wide are its daily ranges
//! compared with the last year. Rebuilt from the method in the open-source Market Lab project.
//! It describes the recent past. It is not a forecast or advice.
//! The same rules are in `src/lib/regime.ts`; both have tests on the same made-up charts.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Trend {
    Up,
    Down,
    Mixed,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Regime {
    pub trend: Trend,
    pub close: f64,
    pub ema50: f64,
    pub ema200: f64,
    /// Change of the 50-day average over the last 10 sessions, as a fraction.
    pub slope50: f64,
    /// Net move over 10 sessions divided by the sum of daily moves: 1 is a straight line, near 0 is chop.
    pub efficiency: f64,
    /// Average true range over 14 sessions, as a fraction of the close.
    pub atr_pct: f64,
    /// Where today's ATR sits among the last year's readings, 0 to 1.
    pub atr_rank: f64,
    /// Fear gauge (India VIX or VIX): last close, change over 5 sessions, and rank in the last year.
    pub vix: Option<(f64, f64, f64)>,
    /// Sessions in the 1-year rank window actually used.
    pub window: usize,
}

pub const YEAR: usize = 260;

pub fn ema(values: &[f64], days: usize) -> Vec<f64> {
    let alpha = 2.0 / (days as f64 + 1.0);
    let mut out = Vec::with_capacity(values.len());
    for (i, &v) in values.iter().enumerate() {
        out.push(if i == 0 {
            v
        } else {
            out[i - 1] + alpha * (v - out[i - 1])
        });
    }
    out
}

/// Share of `past` below `today`, counting ties as half. 0.5 when every reading is the same.
pub fn rank(past: &[f64], today: f64) -> f64 {
    if past.is_empty() {
        return 0.5;
    }
    let below = past.iter().filter(|&&v| v < today).count() as f64;
    let equal = past.iter().filter(|&&v| v == today).count() as f64;
    (below + equal / 2.0) / past.len() as f64
}

/// Bars as (high, low, close), oldest first. Needs at least 210 sessions.
pub fn regime(bars: &[(f64, f64, f64)], vix: &[f64]) -> Option<Regime> {
    let n = bars.len();
    if n < 210 {
        return None;
    }
    let closes: Vec<f64> = bars.iter().map(|b| b.2).collect();
    let (e50, e200) = (ema(&closes, 50), ema(&closes, 200));
    let close = closes[n - 1];
    let (ema50, ema200) = (e50[n - 1], e200[n - 1]);
    let slope50 = ema50 / e50[n - 11] - 1.0;
    let trend = if close > ema200 && ema50 > ema200 {
        Trend::Up
    } else if close < ema200 && ema50 < ema200 {
        Trend::Down
    } else {
        Trend::Mixed
    };
    let path: f64 = (n - 10..n).map(|i| (closes[i] - closes[i - 1]).abs()).sum();
    let efficiency = if path > 0.0 {
        (close - closes[n - 11]).abs() / path
    } else {
        0.0
    };

    let ranges: Vec<f64> = (1..n)
        .map(|i| {
            let (h, l, _) = bars[i];
            let prev = closes[i - 1];
            (h - l).max((h - prev).abs()).max((l - prev).abs())
        })
        .collect();
    // ATR as a fraction of the close, for every session with 14 ranges behind it.
    let atr: Vec<f64> = (14..=ranges.len())
        .map(|end| ranges[end - 14..end].iter().sum::<f64>() / 14.0 / closes[end])
        .collect();
    let atr_pct = *atr.last()?;
    let past = &atr[atr.len().saturating_sub(YEAR + 1)..atr.len() - 1];
    let vix = (vix.len() > 6).then(|| {
        let last = vix[vix.len() - 1];
        let year = &vix[vix.len().saturating_sub(YEAR + 1)..vix.len() - 1];
        (last, last / vix[vix.len() - 6] - 1.0, rank(year, last))
    });
    Some(Regime {
        trend,
        close,
        ema50,
        ema200,
        slope50,
        efficiency,
        atr_pct,
        atr_rank: rank(past, atr_pct),
        vix,
        window: past.len(),
    })
}

/// Plain words for the reading: trend, movement and range.
pub fn words(r: &Regime) -> [&'static str; 3] {
    let trend = match r.trend {
        Trend::Up => "Uptrend",
        Trend::Down => "Downtrend",
        Trend::Mixed => "No clear trend",
    };
    let movement = if r.efficiency >= 0.4 {
        "Moving directly"
    } else if r.efficiency < 0.25 {
        "Choppy"
    } else {
        "In between"
    };
    let range = if r.atr_rank >= 0.7 {
        "Wide daily ranges"
    } else if r.atr_rank < 0.3 {
        "Narrow daily ranges"
    } else {
        "Usual daily ranges"
    };
    [trend, movement, range]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 300 sessions in a straight line, each bar 2 points tall.
    fn line(step: f64) -> Vec<(f64, f64, f64)> {
        (0..300)
            .map(|i| {
                let c = 1000.0 + step * i as f64;
                (c + 1.0, c - 1.0, c)
            })
            .collect()
    }

    #[test]
    fn a_steady_rise_is_an_uptrend_that_moves_directly() {
        let r = regime(&line(2.0), &[]).expect("enough bars");
        assert_eq!(r.trend, Trend::Up);
        assert!((r.efficiency - 1.0).abs() < 1e-9);
        assert!(r.slope50 > 0.0);
        assert_eq!(r.window, YEAR);
        assert_eq!(
            words(&r),
            ["Uptrend", "Moving directly", "Narrow daily ranges"]
        );
    }

    #[test]
    fn a_steady_fall_is_a_downtrend() {
        let r = regime(&line(-2.0), &[]).expect("enough bars");
        assert_eq!(r.trend, Trend::Down);
        assert!(r.slope50 < 0.0);
    }

    #[test]
    fn back_and_forth_is_choppy_and_a_late_jump_in_ranges_ranks_high() {
        let mut bars: Vec<(f64, f64, f64)> = (0..300)
            .map(|i| {
                let c = if i % 2 == 0 { 1000.0 } else { 1004.0 };
                (c + 1.0, c - 1.0, c)
            })
            .collect();
        for bar in bars.iter_mut().skip(290) {
            *bar = (bar.2 + 30.0, bar.2 - 30.0, bar.2);
        }
        let vix: Vec<f64> = (0..300)
            .map(|i| {
                if i < 295 {
                    14.0
                } else {
                    14.0 + (i - 294) as f64
                }
            })
            .collect();
        let r = regime(&bars, &vix).expect("enough bars");
        assert_eq!(words(&r)[1], "Choppy");
        assert!(r.atr_rank > 0.95);
        let (level, change, vix_rank) = r.vix.expect("vix given");
        assert_eq!(level, 19.0);
        assert!((change - (19.0 / 14.0 - 1.0)).abs() < 1e-12);
        assert!(vix_rank > 0.95);
    }

    #[test]
    fn too_few_sessions_give_nothing() {
        assert!(regime(&line(1.0)[..209], &[]).is_none());
    }
}

/// Closes on the sessions both histories share, oldest first.
fn shared(a: &[crate::data::Bar], b: &[crate::data::Bar]) -> Vec<(f64, f64)> {
    let (mut i, mut j, mut out) = (0, 0, Vec::new());
    while i < a.len() && j < b.len() {
        match a[i].day.cmp(&b[j].day) {
            std::cmp::Ordering::Less => i += 1,
            std::cmp::Ordering::Greater => j += 1,
            std::cmp::Ordering::Equal => {
                out.push((a[i].close, b[j].close));
                i += 1;
                j += 1;
            }
        }
    }
    out
}

/// A sector's return over the last `days` shared sessions, and the same minus the index's return.
pub fn versus(
    sector: &[crate::data::Bar],
    index: &[crate::data::Bar],
    days: usize,
) -> Option<(f64, f64)> {
    let both = shared(sector, index);
    let last = *both.last()?;
    let first = *both.get(both.len().checked_sub(days + 1)?)?;
    let own = last.0 / first.0 - 1.0;
    Some((own, own - (last.1 / first.1 - 1.0)))
}

#[cfg(test)]
mod versus_tests {
    use super::*;
    use crate::data::{Bar, Day};

    fn bars(days: &[&str], closes: &[f64]) -> Vec<Bar> {
        days.iter()
            .zip(closes)
            .map(|(d, &c)| Bar {
                day: Day::parse(d).unwrap(),
                open: c,
                high: c,
                low: c,
                close: c,
                volume: 0.0,
            })
            .collect()
    }

    #[test]
    fn sector_moves_are_measured_on_shared_sessions_against_the_index() {
        let sector = bars(
            &["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06"],
            &[100.0, 110.0, 999.0, 121.0],
        );
        let index = bars(
            &["2026-01-01", "2026-01-02", "2026-01-06"],
            &[50.0, 50.0, 55.0],
        );
        // 2026-01-05 is missing from the index, so it is skipped.
        let (own, gap) = versus(&sector, &index, 2).unwrap();
        assert!((own - 0.21).abs() < 1e-12);
        assert!((gap - 0.11).abs() < 1e-12);
        assert!(versus(&sector, &index, 3).is_none());
    }
}
