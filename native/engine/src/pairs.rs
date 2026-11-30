use crate::data::{Day, History, align};
use crate::math::{covariance, stdev};
use std::f64::consts::LN_2;

#[derive(Clone, Debug, PartialEq)]
pub struct Fit {
    pub beta: Vec<f64>,
    pub residuals: Vec<f64>,
    pub errors: Vec<f64>,
}

/// Least squares. `columns` holds one list of values for each input, and each must be as long as `y`.
pub fn ols(columns: &[&[f64]], y: &[f64]) -> Option<Fit> {
    let (n, k) = (y.len(), columns.len());
    if k == 0 || n <= k || columns.iter().any(|column| column.len() != n) {
        return None;
    }
    let dot = |a: &[f64], b: &[f64]| a.iter().zip(b).map(|(x, y)| x * y).sum::<f64>();
    // Gauss-Jordan on [X'X | I] gives the inverse needed for standard errors.
    let mut a: Vec<Vec<f64>> = (0..k)
        .map(|r| {
            let left = columns.iter().map(|column| dot(columns[r], column));
            left.chain((0..k).map(|c| if r == c { 1.0 } else { 0.0 }))
                .collect()
        })
        .collect();
    for col in 0..k {
        let mut pivot = col;
        for r in col + 1..k {
            if a[r][col].abs() > a[pivot][col].abs() {
                pivot = r;
            }
        }
        let size = a[pivot][col].abs();
        if size.is_nan() || size < 1e-14 {
            return None;
        }
        a.swap(col, pivot);
        let scale = a[col][col];
        a[col].iter_mut().for_each(|value| *value /= scale);
        let base = a[col].clone();
        for (r, row) in a.iter_mut().enumerate() {
            if r != col {
                let factor = row[col];
                row.iter_mut()
                    .zip(&base)
                    .for_each(|(value, from)| *value -= factor * from);
            }
        }
    }
    let xty: Vec<f64> = columns.iter().map(|column| dot(column, y)).collect();
    let beta: Vec<f64> = a.iter().map(|row| dot(&row[k..], &xty)).collect();
    let residuals: Vec<f64> = (0..n)
        .map(|i| {
            y[i] - columns
                .iter()
                .zip(&beta)
                .map(|(column, b)| column[i] * b)
                .sum::<f64>()
        })
        .collect();
    let variance = dot(&residuals, &residuals) / (n - k) as f64;
    let errors = a
        .iter()
        .enumerate()
        .map(|(i, row)| (variance * row[k + i]).max(0.0).sqrt())
        .collect();
    Some(Fit {
        beta,
        residuals,
        errors,
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Verdict {
    Cointegrated,
    Weak,
    None,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Critical {
    pub one: f64,
    pub five: f64,
    pub ten: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Pair {
    pub hedge_ratio: f64,
    pub correlation: Option<f64>,
    pub z_scores: Vec<(Day, f64)>,
    pub t_stat: f64,
    pub critical: Critical,
    pub verdict: Verdict,
    /// In sessions.
    pub half_life: Option<f64>,
}

/// Engle-Granger: fits one log price to the other, then runs an ADF(1) test on the spread.
pub fn pair_analysis(left: &History, right: &History, limit: usize) -> Option<Pair> {
    let shared = align(&[left, right], limit)?;
    if shared.days.len() < 120 {
        return None;
    }
    let logs = |closes: &[f64]| closes.iter().map(|close| close.ln()).collect::<Vec<f64>>();
    let (y, x) = (logs(&shared.closes[0]), logs(&shared.closes[1]));
    let ones = vec![1.0; x.len()];
    let fit = ols(&[&ones, &x], &y)?;
    let spread = fit.residuals;
    let sigma = stdev(&spread);
    if sigma < 1e-10 {
        return None;
    }

    let change: Vec<f64> = spread.windows(2).map(|pair| pair[1] - pair[0]).collect();
    let count = change.len() - 1;
    let adf = ols(&[&spread[1..=count], &change[..count]], &change[1..])?;
    if adf.errors[0] == 0.0 {
        return None;
    }
    let t_stat = adf.beta[0] / adf.errors[0];
    // MacKinnon (2010) response surface: two variables, constant in the first regression.
    let t = count as f64;
    let critical = Critical {
        one: -3.9001 - 10.534 / t - 30.03 / (t * t),
        five: -3.3377 - 5.967 / t - 8.98 / (t * t),
        ten: -3.0462 - 4.069 / t - 5.73 / (t * t),
    };
    let reversion = ols(&[&spread[..spread.len() - 1]], &change).map_or(0.0, |found| found.beta[0]);
    let (a, b) = (&shared.returns[0], &shared.returns[1]);
    let scale = stdev(a) * stdev(b);
    Some(Pair {
        hedge_ratio: fit.beta[1],
        correlation: (scale > 0.0).then(|| covariance(a, b) / scale),
        z_scores: shared
            .days
            .iter()
            .zip(&spread)
            .map(|(day, value)| (*day, value / sigma))
            .collect(),
        t_stat,
        critical,
        verdict: if t_stat < critical.five {
            Verdict::Cointegrated
        } else if t_stat < critical.ten {
            Verdict::Weak
        } else {
            Verdict::None
        },
        half_life: (reversion < 0.0 && reversion > -1.0).then(|| -LN_2 / (1.0 + reversion).ln()),
    })
}
