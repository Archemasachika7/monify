//! What you'd actually keep: Indian charges and tax on practice trades.
//!
//! A port of `src/lib/keep.ts`. Rates, sources and the date they were checked are listed there; change both
//! files together. The tests below repeat the three main cases in `tests/keep.test.ts`. This is an estimate for
//! practice, not tax advice.

use std::collections::HashMap;

pub const STT_DELIVERY: f64 = 0.001;
pub const STT_INTRADAY_SELL: f64 = 0.00025;
pub const EXCHANGE: f64 = 0.000_030_7;
pub const SEBI: f64 = 0.000_001;
pub const GST: f64 = 0.18;
pub const STAMP_DELIVERY_BUY: f64 = 0.000_15;
pub const STAMP_INTRADAY_BUY: f64 = 0.000_03;
pub const DP_PER_SELL: f64 = 15.34;
pub const INTRADAY_BROKERAGE_PCT: f64 = 0.0003;
pub const INTRADAY_BROKERAGE_CAP: f64 = 20.0;
pub const STCG: f64 = 0.2;
pub const LTCG: f64 = 0.125;
pub const LTCG_EXEMPTION: f64 = 125_000.0;
pub const CESS: f64 = 0.04;
pub const DEFAULT_SLAB: f64 = 0.3;

const IST_MS: i64 = 19_800_000;
const DAY_MS: i64 = 86_400_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    Buy,
    Sell,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Bucket {
    Intraday,
    Short,
    Long,
}

#[derive(Clone, Debug)]
pub struct Fill {
    pub symbol: String,
    pub side: Side,
    pub qty: f64,
    pub price: f64,
    /// Milliseconds since 1970 (UTC).
    pub time: i64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Charges {
    pub brokerage: f64,
    pub stt: f64,
    pub exchange: f64,
    pub sebi: f64,
    pub gst: f64,
    pub stamp: f64,
}

impl Charges {
    fn add(self, o: Charges) -> Charges {
        Charges {
            brokerage: self.brokerage + o.brokerage,
            stt: self.stt + o.stt,
            exchange: self.exchange + o.exchange,
            sebi: self.sebi + o.sebi,
            gst: self.gst + o.gst,
            stamp: self.stamp + o.stamp,
        }
    }
    pub fn total(&self) -> f64 {
        self.brokerage + self.stt + self.exchange + self.sebi + self.gst + self.stamp
    }
}

/// Charges on one side of one trade, before the DP fee.
pub fn trade_charges(intraday: bool, side: Side, value: f64) -> Charges {
    let brokerage = if intraday { (value * INTRADAY_BROKERAGE_PCT).min(INTRADAY_BROKERAGE_CAP) } else { 0.0 };
    let stt = match (intraday, side) {
        (false, _) => value * STT_DELIVERY,
        (true, Side::Sell) => value * STT_INTRADAY_SELL,
        (true, Side::Buy) => 0.0,
    };
    let exchange = value * EXCHANGE;
    let sebi = value * SEBI;
    let gst = (brokerage + exchange + sebi) * GST;
    let stamp = match side {
        Side::Buy => value * if intraday { STAMP_INTRADAY_BUY } else { STAMP_DELIVERY_BUY },
        Side::Sell => 0.0,
    };
    Charges { brokerage, stt, exchange, sebi, gst, stamp }
}

/// Days since 1970-01-01 for a calendar date. Out-of-range days roll over, so 29 February in a common year is 1 March.
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// Calendar day in India, as days since 1970.
pub fn ist_day(ms: i64) -> i64 {
    (ms + IST_MS).div_euclid(DAY_MS)
}

/// First calendar year of the April-to-March financial year.
pub fn financial_year(ms: i64) -> i64 {
    let (y, m, _) = civil_from_days(ist_day(ms));
    if m >= 4 { y } else { y - 1 }
}

/// Held for more than 12 months: sold after the same date one year later.
pub fn is_long_term(buy: i64, sell: i64) -> bool {
    let (y, m, d) = civil_from_days(ist_day(buy));
    ist_day(sell) > days_from_civil(y + 1, m, d)
}

#[derive(Clone, Debug)]
pub struct Sale {
    pub symbol: String,
    pub bucket: Bucket,
    pub qty: f64,
    pub gross: f64,
    pub charges: f64,
    pub stt: f64,
    pub sold_day: i64,
    pub fy: i64,
}

#[derive(Clone, Debug, Default)]
pub struct Keep {
    pub gross: f64,
    pub charges: Charges,
    pub dp: f64,
    pub intraday_tax: f64,
    pub stcg_tax: f64,
    pub ltcg_tax: f64,
    pub cess: f64,
    pub charges_total: f64,
    pub tax_total: f64,
    pub kept: f64,
    pub unused_loss: f64,
}

/// Matches sells to earlier buys first in, first out, then works out charges and tax. Same rules as `keep()` in TypeScript.
pub fn keep(fills: &[Fill], slab: f64) -> Keep {
    let slab = slab.clamp(0.0, 0.3);
    let mut sorted: Vec<&Fill> = fills.iter().filter(|f| f.qty > 0.0 && f.price > 0.0).collect();
    sorted.sort_by_key(|f| f.time);
    let mut lots: HashMap<&str, Vec<(f64, f64, i64)>> = HashMap::new();
    let mut sales: Vec<Sale> = Vec::new();
    let mut all = Charges::default();

    for f in sorted {
        let queue = lots.entry(f.symbol.as_str()).or_default();
        if f.side == Side::Buy {
            queue.push((f.qty, f.price, f.time));
            continue;
        }
        let mut left = f.qty;
        while left > 0.0 && !queue.is_empty() {
            let (lot_qty, lot_price, lot_time) = queue[0];
            let qty = left.min(lot_qty);
            let intraday = ist_day(lot_time) == ist_day(f.time);
            let c = trade_charges(intraday, Side::Buy, qty * lot_price).add(trade_charges(intraday, Side::Sell, qty * f.price));
            all = all.add(c);
            let bucket = if intraday { Bucket::Intraday } else if is_long_term(lot_time, f.time) { Bucket::Long } else { Bucket::Short };
            sales.push(Sale {
                symbol: f.symbol.clone(),
                bucket,
                qty,
                gross: qty * (f.price - lot_price),
                charges: c.total(),
                stt: c.stt,
                sold_day: ist_day(f.time),
                fy: financial_year(f.time),
            });
            queue[0].0 -= qty;
            left -= qty;
            if queue[0].0 <= 0.0 {
                queue.remove(0);
            }
        }
    }

    // DP fee: once per stock per day when delivery shares leave the demat account, shared by quantity.
    let mut dp_qty: HashMap<(String, i64), f64> = HashMap::new();
    for s in sales.iter().filter(|s| s.bucket != Bucket::Intraday) {
        *dp_qty.entry((s.symbol.clone(), s.sold_day)).or_default() += s.qty;
    }
    for s in sales.iter_mut().filter(|s| s.bucket != Bucket::Intraday) {
        s.charges += DP_PER_SELL * s.qty / dp_qty[&(s.symbol.clone(), s.sold_day)];
    }
    let dp = dp_qty.len() as f64 * DP_PER_SELL;

    let mut years: HashMap<i64, [f64; 3]> = HashMap::new();
    for s in &sales {
        let y = years.entry(s.fy).or_default();
        match s.bucket {
            Bucket::Intraday => y[0] += s.gross - s.charges,
            Bucket::Short => y[1] += s.gross - (s.charges - s.stt),
            Bucket::Long => y[2] += s.gross - (s.charges - s.stt),
        }
    }
    let mut out = Keep { charges: all, dp, ..Keep::default() };
    for [spec, short, long] in years.into_values() {
        if spec > 0.0 {
            out.intraday_tax += spec * slab;
        } else {
            out.unused_loss -= spec;
        }
        let (mut st, mut lt) = (short, long);
        if st < 0.0 && lt > 0.0 {
            let used = (-st).min(lt);
            lt -= used;
            st += used;
        }
        if st < 0.0 {
            out.unused_loss -= st;
            st = 0.0;
        }
        if lt < 0.0 {
            out.unused_loss -= lt;
            lt = 0.0;
        }
        out.stcg_tax += st * STCG;
        out.ltcg_tax += (lt - lt.min(LTCG_EXEMPTION)) * LTCG;
    }
    out.cess = (out.intraday_tax + out.stcg_tax + out.ltcg_tax) * CESS;
    out.gross = sales.iter().map(|s| s.gross).sum();
    out.charges_total = all.total() + dp;
    out.tax_total = out.intraday_tax + out.stcg_tax + out.ltcg_tax + out.cess;
    out.kept = out.gross - out.charges_total - out.tax_total;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Milliseconds for a time in India.
    fn at(y: i64, m: i64, d: i64, h: i64) -> i64 {
        days_from_civil(y, m, d) * DAY_MS + h * 3_600_000 - IST_MS
    }
    fn fill(symbol: &str, side: Side, qty: f64, price: f64, time: i64) -> Fill {
        Fill { symbol: symbol.into(), side, qty, price, time }
    }
    fn close(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-6, "{a} is not {b}");
    }

    #[test]
    fn intraday_matches_typescript() {
        let r = keep(&[fill("TCS.NS", Side::Buy, 100.0, 1000.0, at(2026, 6, 1, 10)), fill("TCS.NS", Side::Sell, 100.0, 1010.0, at(2026, 6, 1, 14))], DEFAULT_SLAB);
        close(r.charges_total, 82.968606);
        close(r.tax_total, 286.1137949);
        close(r.kept, 630.9175991);
    }

    #[test]
    fn short_term_delivery_matches_typescript() {
        let r = keep(&[fill("INFY.NS", Side::Buy, 10.0, 2000.0, at(2026, 5, 4, 11)), fill("INFY.NS", Side::Sell, 10.0, 2200.0, at(2026, 8, 3, 11))], DEFAULT_SLAB);
        close(r.charges_total, 61.911052);
        close(r.kept, 1526.230447);
    }

    #[test]
    fn long_term_uses_exemption() {
        let r = keep(&[fill("ITC.NS", Side::Buy, 1000.0, 100.0, at(2025, 4, 10, 10)), fill("ITC.NS", Side::Sell, 1000.0, 300.0, at(2026, 6, 15, 10))], DEFAULT_SLAB);
        close(r.charges_total, 445.3024);
        close(r.tax_total, 9744.110688);
        let small = keep(&[fill("ITC.NS", Side::Buy, 100.0, 100.0, at(2024, 1, 10, 10)), fill("ITC.NS", Side::Sell, 100.0, 150.0, at(2026, 1, 10, 10))], DEFAULT_SLAB);
        close(small.tax_total, 0.0);
    }

    #[test]
    fn dates() {
        assert!(!is_long_term(at(2025, 6, 1, 10), at(2026, 6, 1, 10)));
        assert!(is_long_term(at(2025, 6, 1, 10), at(2026, 6, 2, 10)));
        assert_eq!(financial_year(at(2026, 3, 31, 23)), 2025);
        assert_eq!(financial_year(at(2026, 4, 1, 0)), 2026);
        assert_eq!(civil_from_days(days_from_civil(2024, 2, 29)), (2024, 2, 29));
    }
}
