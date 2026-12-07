//! MODEL – FORECAST: IBM Granite TinyTimeMixer r2 (512 days in, 96 out; Apache-2.0, see models/NOTICE.txt)
//! run with tract, which is pure Rust, so it works on Windows and Android alike.
//!
//! A forecast is a model's guess from past prices only. To be honest about that, the same model is tested on
//! this stock's own recent past: the range shown is how wrong it was then, and the record compares it with the
//! plain guess "the price stays where it is". If the model does not beat that guess, the app says so.
use std::sync::OnceLock;
use tract_onnx::prelude::*;

/// Days the model reads.
pub const CONTEXT: usize = 512;
/// Days it predicts. Only the first `steps` are shown.
pub const HORIZON: usize = 96;
/// How many past windows the track record uses, and how far apart they start.
pub const TESTS: usize = 20;
const TEST_GAP: usize = 5;

const MODEL_BYTES: &[u8] = include_bytes!("../models/ttm-r2-512-96.onnx");

type Plan = Arc<TypedRunnableModel>;

fn plan() -> Result<&'static Plan, String> {
    static PLAN: OnceLock<Result<Plan, String>> = OnceLock::new();
    PLAN.get_or_init(|| {
        tract_onnx::onnx()
            .model_for_read(&mut &MODEL_BYTES[..])
            .and_then(|model| model.with_input_fact(0, f32::fact([1, CONTEXT, 1]).into()))
            .and_then(|model| model.into_optimized())
            .and_then(|model| model.into_runnable())
            .map_err(|error| format!("The forecast model could not be loaded: {error}"))
    })
    .as_ref()
    .map_err(Clone::clone)
}

/// The model's raw guess for the 96 days after `window` (exactly 512 positive prices).
/// Prices are divided by the last one first, so very large or small prices stay accurate in f32.
pub fn predict(window: &[f64]) -> Result<Vec<f64>, String> {
    if window.len() != CONTEXT {
        return Err(format!("The forecast needs exactly {CONTEXT} days."));
    }
    let last = *window.last().unwrap_or(&0.0);
    if !(last.is_finite() && last > 0.0) || window.iter().any(|v| !v.is_finite()) {
        return Err("The price history has gaps the forecast cannot read.".into());
    }
    let scaled: Vec<f32> = window.iter().map(|v| (v / last) as f32).collect();
    let input = Tensor::from_shape(&[1, CONTEXT, 1], &scaled).map_err(|e| e.to_string())?;
    let output = plan()?
        .run(tvec!(input.into()))
        .map_err(|e| format!("The forecast model failed: {e}"))?;
    let values = output[0]
        .to_plain_array_view::<f32>()
        .map_err(|e| e.to_string())?;
    let guess: Vec<f64> = values.iter().map(|v| f64::from(*v) * last).collect();
    if guess.len() != HORIZON || guess.iter().any(|v| !v.is_finite()) {
        return Err("The forecast model gave an unusable answer.".into());
    }
    Ok(guess)
}

/// How the model did on this stock's recent past, `steps` days ahead.
#[derive(Clone, Debug, PartialEq)]
pub struct Record {
    pub tests: usize,
    /// Average size of the miss after `steps` days, as a share of the price.
    pub model_miss: f64,
    /// The same for the guess "the price stays where it is".
    pub flat_miss: f64,
    /// Share of tests where the model got the direction (up or down) right.
    pub direction: f64,
}

impl Record {
    pub fn beats_flat(&self) -> bool {
        self.model_miss < self.flat_miss
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Forecast {
    /// The model's guess for each of the next `steps` days.
    pub middle: Vec<f64>,
    /// The range its past misses would have covered 8 times in 10.
    pub low: Vec<f64>,
    pub high: Vec<f64>,
    pub record: Record,
}

fn quantile(sorted: &[f64], q: f64) -> f64 {
    let at = q * (sorted.len() - 1) as f64;
    let (below, above) = (at.floor() as usize, at.ceil() as usize);
    sorted[below] + (sorted[above] - sorted[below]) * (at - below as f64)
}

/// The days needed for a forecast with its track record.
pub fn days_needed(steps: usize) -> usize {
    CONTEXT + steps + (TESTS - 1) * TEST_GAP
}

/// Forecast for the `steps` days (1 to 96) after `closes`, with a range and record from the same model's
/// past misses. Needs `days_needed(steps)` daily closes.
pub fn forecast(closes: &[f64], steps: usize) -> Result<Forecast, String> {
    let steps = steps.clamp(1, HORIZON);
    if closes.len() < days_needed(steps) {
        return Err(format!(
            "The forecast needs {} trading days of history; this stock has {}.",
            days_needed(steps),
            closes.len()
        ));
    }
    let n = closes.len();
    // ratio[k][h] = actual / guessed, h days ahead, for each past test.
    let mut ratios: Vec<Vec<f64>> = vec![Vec::with_capacity(TESTS); steps];
    let (mut model_miss, mut flat_miss, mut right) = (0.0, 0.0, 0usize);
    for k in 0..TESTS {
        let end = n - steps - k * TEST_GAP;
        let guess = predict(&closes[end - CONTEXT..end])?;
        let start = closes[end - 1];
        for h in 0..steps {
            ratios[h].push(closes[end + h] / guess[h]);
        }
        let (actual, guessed) = (closes[end + steps - 1], guess[steps - 1]);
        model_miss += (guessed / actual - 1.0).abs();
        flat_miss += (start / actual - 1.0).abs();
        if (guessed - start).signum() == (actual - start).signum() {
            right += 1;
        }
    }
    let guess = predict(&closes[n - CONTEXT..])?;
    let (mut low, mut high) = (Vec::with_capacity(steps), Vec::with_capacity(steps));
    for (h, ratio) in ratios.iter_mut().enumerate() {
        ratio.sort_by(f64::total_cmp);
        low.push(guess[h] * quantile(ratio, 0.1).min(1.0));
        high.push(guess[h] * quantile(ratio, 0.9).max(1.0));
    }
    Ok(Forecast {
        middle: guess[..steps].to_vec(),
        low,
        high,
        record: Record {
            tests: TESTS,
            model_miss: model_miss / TESTS as f64,
            flat_miss: flat_miss / TESTS as f64,
            direction: right as f64 / TESTS as f64,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reference() -> serde_json::Value {
        serde_json::from_str(include_str!("../models/ttm-reference.json")).unwrap()
    }

    #[test]
    fn matches_pytorch_on_the_reference_cases() {
        let reference = reference();
        for (name, case) in reference["cases"].as_object().unwrap() {
            let input: Vec<f64> = case["input"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_f64().unwrap())
                .collect();
            let expected: Vec<f64> = case["output"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_f64().unwrap())
                .collect();
            let got = predict(&input).unwrap();
            for (g, e) in got.iter().zip(&expected) {
                assert!((g / e - 1.0).abs() < 1e-3, "{name}: {g} vs {e}");
            }
        }
    }

    #[test]
    fn forecast_has_a_range_around_its_guess_and_a_record() {
        let reference = reference();
        let walk: Vec<f64> = reference["cases"]["walk"]["input"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_f64().unwrap())
            .collect();
        // Extend the 512-day walk so there is room for the track record.
        let mut closes = walk.clone();
        closes.extend(
            walk.iter()
                .take(days_needed(20) - walk.len())
                .map(|v| v * walk[511] / walk[0]),
        );
        let result = forecast(&closes, 20).unwrap();
        assert_eq!(result.middle.len(), 20);
        for h in 0..20 {
            assert!(result.low[h] <= result.middle[h] && result.middle[h] <= result.high[h]);
        }
        assert_eq!(result.record.tests, TESTS);
        assert!((0.0..=1.0).contains(&result.record.direction));
        assert!(result.record.model_miss.is_finite() && result.record.flat_miss.is_finite());
    }

    #[test]
    fn short_or_broken_history_is_refused() {
        assert!(forecast(&[100.0; 300], 20).unwrap_err().contains("needs"));
        let mut gap = vec![100.0; CONTEXT];
        gap[10] = f64::NAN;
        assert!(predict(&gap).is_err());
        assert!((quantile(&[1.0, 2.0, 3.0], 0.5) - 2.0).abs() < 1e-12);
    }
}
