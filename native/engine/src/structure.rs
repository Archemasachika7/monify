//! Price structure on daily bars: swing highs and lows, breaks of structure, and fair-value gaps.
//! Methods follow the open-source Market Lab project's descriptions, rebuilt here from the method only.
//! These describe what the chart already did. They are not signals or advice.
//! The same rules are in `src/lib/structure.ts`; both have tests with the same small charts.

/// A swing: a bar whose high (or low) beats `n` bars on each side. It is only known `n` bars later.
#[derive(Clone, Debug, PartialEq)]
pub struct Swing {
    pub index: usize,
    pub price: f64,
    pub high: bool,
    /// HH, LH (highs) or HL, LL (lows), compared with the previous swing of the same kind. Empty for the first.
    pub label: &'static str,
}

/// A close beyond the last confirmed swing. With the trend it is a break of structure (BOS); against it, a
/// change of character (CHoCH).
#[derive(Clone, Debug, PartialEq)]
pub struct Break {
    pub index: usize,
    pub level: f64,
    pub from: usize,
    pub up: bool,
    pub choch: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum GapState {
    Open,
    Touched,
    Filled,
}

/// A fair-value gap: three bars where the first and third do not overlap. Upward when the third bar's low is
/// above the first bar's high.
#[derive(Clone, Debug, PartialEq)]
pub struct Gap {
    pub index: usize,
    pub top: f64,
    pub bottom: f64,
    pub up: bool,
    pub state: GapState,
    /// The bar that filled it, if any.
    pub filled_at: Option<usize>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Structure {
    pub swings: Vec<Swing>,
    pub breaks: Vec<Break>,
    pub gaps: Vec<Gap>,
}

/// Bars as (high, low, close).
pub fn swings(bars: &[(f64, f64, f64)], n: usize) -> Vec<Swing> {
    let mut out: Vec<Swing> = Vec::new();
    if bars.len() < 2 * n + 1 {
        return out;
    }
    for i in n..bars.len() - n {
        let (h, l, _) = bars[i];
        let left = &bars[i - n..i];
        let right = &bars[i + 1..=i + n];
        if left.iter().all(|b| h > b.0) && right.iter().all(|b| h >= b.0) {
            out.push(Swing {
                index: i,
                price: h,
                high: true,
                label: "",
            });
        }
        if left.iter().all(|b| l < b.1) && right.iter().all(|b| l <= b.1) {
            out.push(Swing {
                index: i,
                price: l,
                high: false,
                label: "",
            });
        }
    }
    let (mut last_high, mut last_low): (Option<f64>, Option<f64>) = (None, None);
    for swing in &mut out {
        if swing.high {
            swing.label = match last_high {
                Some(p) if swing.price > p => "HH",
                Some(_) => "LH",
                None => "",
            };
            last_high = Some(swing.price);
        } else {
            swing.label = match last_low {
                Some(p) if swing.price < p => "LL",
                Some(_) => "HL",
                None => "",
            };
            last_low = Some(swing.price);
        }
    }
    out
}

/// Breaks of the last confirmed swing high or low by a close. A swing counts only once it is confirmed.
pub fn breaks(bars: &[(f64, f64, f64)], swings: &[Swing], n: usize) -> Vec<Break> {
    let mut out = Vec::new();
    // 1 = up, -1 = down, 0 = not set yet.
    let mut trend = 0i8;
    let (mut high, mut low): (Option<&Swing>, Option<&Swing>) = (None, None);
    let mut next = 0;
    for (i, bar) in bars.iter().enumerate() {
        while next < swings.len() && swings[next].index + n <= i {
            if swings[next].high {
                high = Some(&swings[next])
            } else {
                low = Some(&swings[next])
            }
            next += 1;
        }
        let close = bar.2;
        if let Some(s) = high.filter(|s| close > s.price) {
            out.push(Break {
                index: i,
                level: s.price,
                from: s.index,
                up: true,
                choch: trend == -1,
            });
            trend = 1;
            high = None;
        }
        if let Some(s) = low.filter(|s| close < s.price) {
            out.push(Break {
                index: i,
                level: s.price,
                from: s.index,
                up: false,
                choch: trend == 1,
            });
            trend = -1;
            low = None;
        }
    }
    out
}

/// Fair-value gaps and whether later bars reached into them (touched) or through them (filled).
pub fn gaps(bars: &[(f64, f64, f64)]) -> Vec<Gap> {
    let mut out = Vec::new();
    for i in 2..bars.len() {
        let (first, third) = (bars[i - 2], bars[i]);
        let found = if third.1 > first.0 {
            Some((third.1, first.0, true))
        } else if third.0 < first.1 {
            Some((first.1, third.0, false))
        } else {
            None
        };
        let Some((top, bottom, up)) = found else {
            continue;
        };
        let mut gap = Gap {
            index: i,
            top,
            bottom,
            up,
            state: GapState::Open,
            filled_at: None,
        };
        for (j, later) in bars.iter().enumerate().skip(i + 1) {
            let (reach_in, reach_through) = if up {
                (later.1 < top, later.1 <= bottom)
            } else {
                (later.0 > bottom, later.0 >= top)
            };
            if reach_through {
                gap.state = GapState::Filled;
                gap.filled_at = Some(j);
                break;
            }
            if reach_in {
                gap.state = GapState::Touched;
            }
        }
        out.push(gap);
    }
    out
}

/// Everything at once, with `n` = 2 bars on each side for swings.
pub fn structure(bars: &[(f64, f64, f64)]) -> Structure {
    let n = 2;
    let swings = swings(bars, n);
    let breaks = breaks(bars, &swings, n);
    Structure {
        gaps: gaps(bars),
        breaks,
        swings,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same chart is used in `tests/structure.test.ts`.
    fn chart() -> Vec<(f64, f64, f64)> {
        vec![
            (10.0, 9.0, 9.5),
            (11.0, 10.0, 10.5),
            (13.0, 11.0, 12.5),
            (12.0, 10.5, 11.0),
            (11.5, 10.0, 10.2),
            (12.5, 10.8, 12.0),
            (14.0, 12.6, 13.8),
            (13.5, 12.0, 12.4),
            (12.8, 11.5, 11.8),
            (12.0, 9.5, 9.8),
            (11.0, 9.0, 10.5),
            (10.8, 9.6, 10.0),
            (10.0, 8.0, 8.2),
        ]
    }

    #[test]
    fn swings_are_labelled_against_the_last_one_of_their_kind() {
        let s = swings(&chart(), 2);
        let got: Vec<(usize, bool, &str)> = s.iter().map(|x| (x.index, x.high, x.label)).collect();
        // Bar 10 is not a swing low: bar 12 goes lower.
        assert_eq!(got, vec![(2, true, ""), (4, false, ""), (6, true, "HH")]);
    }

    #[test]
    fn a_close_over_a_confirmed_swing_high_is_a_break_and_a_reversal_is_a_change_of_character() {
        let bars = chart();
        let b = breaks(&bars, &swings(&bars, 2), 2);
        let got: Vec<(usize, bool, bool)> = b.iter().map(|x| (x.index, x.up, x.choch)).collect();
        // Bar 6 closes above the bar-2 high (confirmed at bar 4); bar 9 closes below the bar-4 low, against the trend.
        assert_eq!(got, vec![(6, true, false), (9, false, true)]);
    }

    #[test]
    fn gaps_are_found_and_marked_filled_when_price_goes_through_them() {
        let g = gaps(&chart());
        let first = g
            .iter()
            .find(|x| x.index == 6)
            .expect("an upward gap at bar 6");
        assert!(first.up);
        // Between bar 4's high and bar 6's low; bar 7 reaches in, bar 8 goes through.
        assert_eq!((first.top, first.bottom), (12.6, 11.5));
        assert_eq!(first.state, GapState::Filled);
        assert_eq!(first.filled_at, Some(8));
    }
}
