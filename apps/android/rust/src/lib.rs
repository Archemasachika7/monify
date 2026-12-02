use monify_engine::scenarios::{ScenarioOptions, bootstrap_paths};
use std::{panic, slice};

const MAX_HORIZON: usize = 126;
const MAX_RETURNS: usize = 4096;
const STAT_COUNT: usize = 4;
const BAND_WIDTH: usize = 5;

/// Computes the Desk scenario statistics followed by five quantiles per day.
///
/// # Safety
/// The input must point to `count` readable doubles. The output must point to
/// `out_count` initialized, writable doubles. Both buffers must be aligned and disjoint.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn monify_bootstrap(
    input: *const f64,
    count: usize,
    horizon: usize,
    keep_drift: u8,
    output: *mut f64,
    out_count: usize,
) -> bool {
    if input.is_null()
        || output.is_null()
        || !(100..=MAX_RETURNS).contains(&count)
        || !(1..=MAX_HORIZON).contains(&horizon)
        || out_count != STAT_COUNT + (horizon + 1) * BAND_WIDTH
    {
        return false;
    }

    // The JNI caller owns both arrays for the entire call.
    let returns = unsafe { slice::from_raw_parts(input, count) };
    let out = unsafe { slice::from_raw_parts_mut(output, out_count) };
    let mut options = ScenarioOptions::new(horizon);
    options.keep_drift = keep_drift != 0;
    options.threads = 4;
    let Ok(Some(result)) = panic::catch_unwind(|| bootstrap_paths(returns, &options)) else {
        return false;
    };

    out[..STAT_COUNT].copy_from_slice(&[
        result.chance_of_loss,
        result.chance_of_drawdown10,
        result.var95,
        result.shortfall95,
    ]);
    let (bands, _) = out[STAT_COUNT..].as_chunks_mut::<BAND_WIDTH>();
    for (values, band) in bands.iter_mut().zip(result.bands) {
        *values = [band.p5, band.p25, band.p50, band.p75, band.p95];
    }
    out.iter().all(|value| value.is_finite())
}
