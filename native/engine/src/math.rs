use std::f64::consts::{PI, SQRT_2};

pub fn mean(values: &[f64]) -> f64 {
    values.iter().sum::<f64>() / values.len() as f64
}

/// Sample covariance. Zero when there are fewer than two pairs or the lengths differ.
pub fn covariance(x: &[f64], y: &[f64]) -> f64 {
    if x.len() < 2 || x.len() != y.len() {
        return 0.0;
    }
    let (x_mean, y_mean) = (mean(x), mean(y));
    let sum: f64 = x
        .iter()
        .zip(y)
        .map(|(a, b)| (a - x_mean) * (b - y_mean))
        .sum();
    sum / (x.len() - 1) as f64
}

pub fn stdev(values: &[f64]) -> f64 {
    covariance(values, values).sqrt()
}

/// The two positions a quantile falls between, and how far it is from the first.
pub(crate) fn quantile_position(len: usize, p: f64) -> (usize, usize, f64) {
    let at = (len - 1) as f64 * p;
    (at.floor() as usize, at.ceil() as usize, at - at.floor())
}

/// Linear-interpolated quantile of ascending values. `sorted` must not be empty, and `p` must be from 0 to 1.
pub fn quantile(sorted: &[f64], p: f64) -> f64 {
    let (low, high, part) = quantile_position(sorted.len(), p);
    sorted[low] + (sorted[high] - sorted[low]) * part
}

/// Standard normal CDF (Abramowitz and Stegun 7.1.26), kept the same as the TypeScript version.
pub fn norm_cdf(x: f64) -> f64 {
    let z = x.abs() / SQRT_2;
    let t = 1.0 / (1.0 + 0.3275911 * z);
    let poly = t
        * (0.254829592
            + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
    let erf = 1.0 - poly * (-z * z).exp();
    if x >= 0.0 {
        (1.0 + erf) / 2.0
    } else {
        (1.0 - erf) / 2.0
    }
}

pub(crate) fn norm_pdf(x: f64) -> f64 {
    (-x * x / 2.0).exp() / (2.0 * PI).sqrt()
}

pub(crate) fn all_finite(values: &[f64]) -> bool {
    values.iter().all(|value| value.is_finite())
}

pub(crate) fn sorted(values: &[f64]) -> Vec<f64> {
    let mut out = values.to_vec();
    out.sort_unstable_by(f64::total_cmp);
    out
}
