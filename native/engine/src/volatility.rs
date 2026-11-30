use crate::data::{Bar, Day};
use crate::math::{mean, quantile, sorted, stdev};
use std::f64::consts::LN_2;

const YEAR: f64 = 252.0;
pub const CONE_WINDOWS: [usize; 6] = [10, 20, 40, 60, 90, 120];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum VolModel {
    YangZhang,
    CloseToClose,
    Ewma,
    GarmanKlass,
    RogersSatchell,
    Parkinson,
}

impl VolModel {
    pub const ALL: [Self; 6] = [
        Self::YangZhang,
        Self::CloseToClose,
        Self::Ewma,
        Self::GarmanKlass,
        Self::RogersSatchell,
        Self::Parkinson,
    ];

    pub fn label(self) -> &'static str {
        match self {
            Self::YangZhang => "Yang-Zhang",
            Self::CloseToClose => "Close to close",
            Self::Ewma => "EWMA (0.94)",
            Self::GarmanKlass => "Garman-Klass",
            Self::RogersSatchell => "Rogers-Satchell",
            Self::Parkinson => "Parkinson",
        }
    }
}

/// Each bar's part of the formula. Working these out once makes rolling windows cheap.
struct Terms {
    model: VolModel,
    main: Vec<f64>,
    /// Yang-Zhang also needs the overnight and daytime moves.
    overnight: Vec<f64>,
    session: Vec<f64>,
}

impl Terms {
    fn new(bars: &[Bar], model: VolModel) -> Self {
        // The first bar has no earlier close. No window reads its value, because each window needs an extra bar.
        let from_prior = |price: fn(&Bar) -> f64| -> Vec<f64> {
            (0..bars.len())
                .map(|i| {
                    if i == 0 {
                        0.0
                    } else {
                        (price(&bars[i]) / bars[i - 1].close).ln()
                    }
                })
                .collect()
        };
        let each = |term: fn(&Bar) -> f64| -> Vec<f64> { bars.iter().map(term).collect() };
        let main = match model {
            VolModel::CloseToClose | VolModel::Ewma => from_prior(|b| b.close),
            VolModel::Parkinson => each(|b| (b.high / b.low).ln().powi(2)),
            VolModel::GarmanKlass => each(|b| {
                0.5 * (b.high / b.low).ln().powi(2)
                    - (2.0 * LN_2 - 1.0) * (b.close / b.open).ln().powi(2)
            }),
            VolModel::RogersSatchell | VolModel::YangZhang => each(|b| {
                (b.high / b.close).ln() * (b.high / b.open).ln()
                    + (b.low / b.close).ln() * (b.low / b.open).ln()
            }),
        };
        let (overnight, session) = if model == VolModel::YangZhang {
            (from_prior(|b| b.open), each(|b| (b.close / b.open).ln()))
        } else {
            (Vec::new(), Vec::new())
        };
        Self {
            model,
            main,
            overnight,
            session,
        }
    }

    /// Annualized volatility of the `window` bars before `end`. Needs `window < end`.
    fn at(&self, end: usize, window: usize) -> f64 {
        let range = end - window..end;
        let main = &self.main[range.clone()];
        let variance = match self.model {
            VolModel::CloseToClose => stdev(main).powi(2),
            // Start with the first squared return, then give older days less weight.
            VolModel::Ewma => main[1..]
                .iter()
                .fold(main[0] * main[0], |v, r| 0.94 * v + 0.06 * r * r),
            VolModel::Parkinson => mean(main) / (4.0 * LN_2),
            VolModel::GarmanKlass | VolModel::RogersSatchell => mean(main),
            VolModel::YangZhang => {
                let n = window as f64;
                let k = 0.34 / (1.34 + (n + 1.0) / (n - 1.0));
                stdev(&self.overnight[range.clone()]).powi(2)
                    + k * stdev(&self.session[range]).powi(2)
                    + (1.0 - k) * mean(main)
            }
        };
        (variance.max(0.0) * YEAR).sqrt()
    }
}

/// Annualized volatility of the last `window` sessions. Needs `window + 1` bars.
pub fn volatility(bars: &[Bar], window: usize, model: VolModel) -> Option<f64> {
    if window < 2 || bars.len() <= window {
        return None;
    }
    let used = &bars[bars.len() - window - 1..];
    used.iter()
        .all(Bar::has_valid_prices)
        .then(|| Terms::new(used, model).at(used.len(), window))
}

fn rolling(terms: &Terms, bars: usize, window: usize) -> Vec<f64> {
    if window < 2 {
        Vec::new()
    } else {
        (window + 1..=bars)
            .map(|end| terms.at(end, window))
            .collect()
    }
}

pub fn rolling_vol(bars: &[Bar], window: usize, model: VolModel) -> Vec<(Day, f64)> {
    if window < 2 || bars.len() <= window || !bars.iter().all(Bar::has_valid_prices) {
        return Vec::new();
    }
    let values = rolling(&Terms::new(bars, model), bars.len(), window);
    bars[window..]
        .iter()
        .zip(values)
        .map(|(bar, value)| (bar.day, value))
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ConeRow {
    pub window: usize,
    pub now: f64,
    pub min: f64,
    pub q25: f64,
    pub median: f64,
    pub q75: f64,
    pub max: f64,
    /// Share of past values that were lower than today's.
    pub percentile: f64,
}

/// Compares today's volatility with its own history, for several window lengths.
pub fn vol_cone(bars: &[Bar], windows: &[usize], model: VolModel) -> Vec<ConeRow> {
    if !bars.iter().all(Bar::has_valid_prices) {
        return Vec::new();
    }
    let terms = Terms::new(bars, model);
    windows
        .iter()
        .filter_map(|&window| {
            // Twenty values need `window + 20` bars. Checking first also avoids very large window numbers.
            if bars.len() < window.checked_add(20)? {
                return None;
            }
            let history = rolling(&terms, bars.len(), window);
            let now = *history.last()?;
            let values = sorted(&history);
            Some(ConeRow {
                window,
                now,
                min: values[0],
                q25: quantile(&values, 0.25),
                median: quantile(&values, 0.5),
                q75: quantile(&values, 0.75),
                max: values[values.len() - 1],
                percentile: values.partition_point(|value| *value < now) as f64
                    / values.len() as f64,
            })
        })
        .collect()
}
