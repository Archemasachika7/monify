use crate::math::{norm_cdf, norm_pdf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OptionKind {
    Call,
    Put,
}

/// `vol` and `rate` are yearly fractions, so 0.2 means 20%. `days` are calendar days.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct OptionInput {
    pub spot: f64,
    pub strike: f64,
    pub days: f64,
    pub vol: f64,
    pub rate: f64,
    pub kind: OptionKind,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct OptionValue {
    pub price: f64,
    pub delta: f64,
    pub gamma: f64,
    /// For each percentage point.
    pub vega: f64,
    /// For each calendar day.
    pub theta: f64,
    /// For each percentage point.
    pub rho: f64,
    pub chance_in_money: f64,
}

/// European Black-Scholes without dividends.
pub fn black_scholes(input: &OptionInput) -> Option<OptionValue> {
    let OptionInput {
        spot,
        strike,
        days,
        vol,
        rate,
        kind,
    } = *input;
    let positive = [spot, strike, days, vol]
        .iter()
        .all(|value| value.is_finite() && *value > 0.0);
    if !positive || !rate.is_finite() {
        return None;
    }
    let t = days / 365.0;
    let root = t.sqrt();
    let d1 = ((spot / strike).ln() + (rate + vol * vol / 2.0) * t) / (vol * root);
    let d2 = d1 - vol * root;
    let discounted = strike * (-rate * t).exp();
    let sign = match kind {
        OptionKind::Call => 1.0,
        OptionKind::Put => -1.0,
    };
    let in_money = norm_cdf(sign * d2);
    Some(OptionValue {
        price: sign * (spot * norm_cdf(sign * d1) - discounted * in_money),
        delta: sign * norm_cdf(sign * d1),
        gamma: norm_pdf(d1) / (spot * vol * root),
        vega: spot * norm_pdf(d1) * root / 100.0,
        theta: (-spot * norm_pdf(d1) * vol / (2.0 * root) - sign * rate * discounted * in_money)
            / 365.0,
        rho: sign * discounted * t * in_money / 100.0,
        chance_in_money: in_money,
    })
}

/// Finds the volatility that gives this market price. It ignores `input.vol`.
/// Returns nothing when no volatility from 0.1% to 500% fits.
pub fn implied_vol(price: f64, input: &OptionInput) -> Option<f64> {
    let at = |vol: f64| black_scholes(&OptionInput { vol, ..*input }).map(|value| value.price);
    let (mut low, mut high) = (0.001, 5.0);
    if !(price > at(low)? && price < at(high)?) {
        return None;
    }
    for _ in 0..80 {
        let middle = (low + high) / 2.0;
        if at(middle)? < price {
            low = middle;
        } else {
            high = middle;
        }
    }
    Some((low + high) / 2.0)
}
