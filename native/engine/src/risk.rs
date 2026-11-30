use crate::data::Day;
use crate::math::{all_finite, mean, norm_cdf, quantile, sorted, stdev};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Performance {
    pub total_return: f64,
    pub max_drawdown: f64,
    pub annual_vol: f64,
    /// Assumes a 0% risk-free rate.
    pub sharpe: Option<f64>,
}

/// Past results for a list of prices. Needs at least three.
pub fn performance(prices: &[f64]) -> Option<Performance> {
    let usable = prices.iter().all(|price| price.is_finite() && *price > 0.0);
    if prices.len() < 3 || !usable {
        return None;
    }
    let changes: Vec<f64> = prices
        .windows(2)
        .map(|pair| pair[1] / pair[0] - 1.0)
        .collect();
    let sigma = stdev(&changes);
    let (mut peak, mut max_drawdown) = (0.0_f64, 0.0_f64);
    for price in prices {
        peak = peak.max(*price);
        max_drawdown = max_drawdown.max(1.0 - price / peak);
    }
    let year = 252.0_f64.sqrt();
    Some(Performance {
        total_return: prices[prices.len() - 1] / prices[0] - 1.0,
        max_drawdown,
        annual_vol: sigma * year,
        sharpe: (sigma > 1e-12).then(|| mean(&changes) / sigma * year),
    })
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bin {
    pub from: f64,
    pub to: f64,
    pub count: usize,
    /// How many returns a normal distribution would put here.
    pub normal: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Distribution {
    pub n: usize,
    pub mean: f64,
    pub sigma: f64,
    pub skew: f64,
    pub excess_kurtosis: f64,
    pub bins: Vec<Bin>,
    pub beyond3: usize,
    pub normal_beyond3: f64,
    pub worst: f64,
    pub best: f64,
}

pub fn distribution(returns: &[f64], bin_count: usize) -> Option<Distribution> {
    let count = returns.len();
    if count < 60 || bin_count == 0 || !all_finite(returns) {
        return None;
    }
    let n = count as f64;
    let mu = mean(returns);
    let moment = |power: i32| returns.iter().map(|r| (r - mu).powi(power)).sum::<f64>() / n;
    let m2 = moment(2);
    if m2 < 1e-14 {
        return None;
    }
    let sigma = stdev(returns);
    let values = sorted(returns);
    let (worst, best) = (values[0], values[count - 1]);
    let reach = (worst - mu).abs().max((best - mu).abs()) * 1.0001;
    let low = mu - reach;
    let width = 2.0 * reach / bin_count as f64;
    let mut bins: Vec<Bin> = (0..bin_count)
        .map(|i| {
            let from = low + i as f64 * width;
            let to = from + width;
            Bin {
                from,
                to,
                count: 0,
                normal: n * (norm_cdf((to - mu) / sigma) - norm_cdf((from - mu) / sigma)),
            }
        })
        .collect();
    for r in returns {
        bins[(((r - low) / width) as usize).min(bin_count - 1)].count += 1;
    }
    Some(Distribution {
        n: count,
        mean: mu,
        sigma,
        skew: moment(3) / m2.powf(1.5),
        excess_kurtosis: moment(4) / m2.powi(2) - 3.0,
        bins,
        beyond3: returns
            .iter()
            .filter(|r| (*r - mu).abs() > 3.0 * sigma)
            .count(),
        normal_beyond3: n * 2.0 * (1.0 - norm_cdf(3.0)),
        worst,
        best,
    })
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct VarPoint {
    pub day: Day,
    pub actual: f64,
    pub limit: f64,
    pub breach: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct VarBacktest {
    pub points: Vec<VarPoint>,
    pub breaches: usize,
    pub expected: f64,
    pub p_value: f64,
}

/// Forecasts each day's VaR using only the `lookback` returns before it, then counts the days that broke it.
/// `level` is 0.05 for 95% VaR.
pub fn backtest_var(
    returns: &[f64],
    days: &[Day],
    lookback: usize,
    level: f64,
) -> Option<VarBacktest> {
    let enough = lookback
        .checked_add(60)
        .is_some_and(|needed| returns.len() >= needed);
    let valid = lookback > 0 && level > 0.0 && level < 1.0 && all_finite(returns);
    if returns.len() != days.len() || !enough || !valid {
        return None;
    }
    // Keep the window sorted: take out the oldest return and add the newest, instead of sorting it again each day.
    let mut window = sorted(&returns[..lookback]);
    let mut points = Vec::with_capacity(returns.len() - lookback);
    for i in lookback..returns.len() {
        let (oldest, actual) = (returns[i - lookback], returns[i]);
        let limit = quantile(&window, level);
        points.push(VarPoint {
            day: days[i],
            actual,
            limit,
            breach: actual < limit,
        });
        window.remove(window.partition_point(|value| value.total_cmp(&oldest).is_lt()));
        window.insert(
            window.partition_point(|value| value.total_cmp(&actual).is_lt()),
            actual,
        );
    }
    let breaches = points.iter().filter(|point| point.breach).count();
    let expected = points.len() as f64 * level;
    Some(VarBacktest {
        breaches,
        expected,
        p_value: kupiec(points.len(), breaches, level),
        points,
    })
}

/// Kupiec's test: how likely a gap this large is when the model is right.
pub fn kupiec(n: usize, breaches: usize, level: f64) -> f64 {
    let (hits, misses) = (breaches as f64, n as f64 - breaches as f64);
    let likelihood = |p: f64| {
        (if hits != 0.0 { hits * p.ln() } else { 0.0 })
            + (if misses != 0.0 {
                misses * (1.0 - p).ln()
            } else {
                0.0
            })
    };
    let ratio = (-2.0 * (likelihood(level) - likelihood(hits / n as f64))).max(0.0);
    2.0 * (1.0 - norm_cdf(ratio.sqrt())) // chi-squared with one degree of freedom
}
