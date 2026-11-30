use crate::math::{all_finite, mean, quantile, quantile_position, sorted};
use std::thread;

/// The same small generator as the TypeScript version, so the same seed gives the same scenarios.
#[derive(Clone, Copy, Debug)]
pub struct SeededRandom {
    state: u32,
}

impl SeededRandom {
    pub fn new(seed: u32) -> Self {
        Self { state: seed }
    }

    /// The next number, from 0 up to but not including 1.
    #[inline]
    pub fn next_f64(&mut self) -> f64 {
        self.state = self.state.wrapping_add(0x6d2b_79f5);
        let mut t = self.state;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }
}

/// Each value takes 8 bytes, so this keeps one run below about 200 MB, plus a smaller working copy per thread.
pub const MAX_VALUES: usize = 25_200_000;
const LEVELS: [f64; 5] = [0.05, 0.25, 0.5, 0.75, 0.95];

#[derive(Clone, Copy, Debug)]
pub struct ScenarioOptions {
    pub horizon: usize,
    pub paths: usize,
    pub block_length: f64,
    pub keep_drift: bool,
    pub seed: u32,
    /// Zero uses every processor thread. The result is the same for any number.
    pub threads: usize,
}

impl ScenarioOptions {
    pub fn new(horizon: usize) -> Self {
        Self {
            horizon,
            paths: 4000,
            block_length: 10.0,
            keep_drift: false,
            seed: 7,
            threads: 0,
        }
    }
}

/// Price levels on one day, as multiples of today's price.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Band {
    pub p5: f64,
    pub p25: f64,
    pub p50: f64,
    pub p75: f64,
    pub p95: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Scenarios {
    /// Today, followed by one band for each future day.
    pub bands: Vec<Band>,
    pub paths: usize,
    pub horizon: usize,
    pub chance_of_loss: f64,
    pub chance_of_drawdown10: f64,
    pub var95: f64,
    pub shortfall95: f64,
}

struct Walk<'a> {
    pool: &'a [f64],
    jump: f64,
    horizon: usize,
}

impl Walk<'_> {
    #[inline]
    fn pick(&self, random: &mut SeededRandom) -> usize {
        (random.next_f64() * self.pool.len() as f64) as usize
    }

    /// Uses up one path's random numbers without working out its prices.
    fn skip(&self, random: &mut SeededRandom) {
        random.next_f64();
        for _ in 1..self.horizon {
            if random.next_f64() < self.jump {
                random.next_f64();
            }
        }
    }

    /// Returns total log returns, grouped by day, and each path's largest log drop from its peak.
    fn run(&self, mut random: SeededRandom, paths: usize) -> (Vec<f64>, Vec<f64>) {
        let mut totals = vec![0.0; self.horizon * paths];
        let mut drops = vec![0.0; paths];
        for (path, drop) in drops.iter_mut().enumerate() {
            let mut index = self.pick(&mut random);
            let (mut total, mut peak, mut worst) = (0.0_f64, 0.0_f64, 0.0_f64);
            for (step, day) in totals.chunks_exact_mut(paths).enumerate() {
                if step > 0 {
                    index = if random.next_f64() < self.jump {
                        self.pick(&mut random)
                    } else if index + 1 == self.pool.len() {
                        0
                    } else {
                        index + 1
                    };
                }
                total += self.pool[index];
                peak = peak.max(total);
                worst = worst.min(total - peak);
                day[path] = total;
            }
            *drop = worst;
        }
        (totals, drops)
    }
}

/// Puts the values at the `wanted` positions where sorting would put them, without sorting the rest.
fn place(values: &mut [f64], offset: usize, wanted: &[usize]) {
    if wanted.is_empty() {
        return;
    }
    let middle = wanted.len() / 2;
    let position = wanted[middle];
    let (left, _, right) = values.select_nth_unstable_by(position - offset, f64::total_cmp);
    place(left, offset, &wanted[..middle]);
    place(right, position + 1, &wanted[middle + 1..]);
}

fn band(totals: &mut [f64], wanted: &[usize]) -> Band {
    place(totals, 0, wanted);
    // exp() keeps values in order, so only the chosen values need it.
    let [p5, p25, p50, p75, p95] = LEVELS.map(|p| {
        let (low, high, part) = quantile_position(totals.len(), p);
        let (from, to) = (totals[low].exp(), totals[high].exp());
        from + (to - from) * part
    });
    Band {
        p5,
        p25,
        p50,
        p75,
        p95,
    }
}

/// Stationary bootstrap (Politis-Romano). It repeats runs of real days, with an average length of
/// `block_length`, which keeps large moves and some volatility clustering.
///
/// Returns nothing when there are fewer than 100 returns, an option is not valid, or the run is too large.
pub fn bootstrap_paths(returns: &[f64], options: &ScenarioOptions) -> Option<Scenarios> {
    let ScenarioOptions {
        horizon,
        paths,
        block_length,
        keep_drift,
        seed,
        threads,
    } = *options;
    let fits = horizon
        .checked_mul(paths)
        .is_some_and(|values| (1..=MAX_VALUES).contains(&values));
    let valid = block_length.is_finite() && block_length >= 1.0 && all_finite(returns);
    if returns.len() < 100 || !fits || !valid {
        return None;
    }
    let drift = if keep_drift { 0.0 } else { mean(returns) };
    let pool: Vec<f64> = returns.iter().map(|r| r - drift).collect();
    let walk = Walk {
        pool: &pool,
        jump: 1.0 / block_length,
        horizon,
    };
    let available = thread::available_parallelism().map_or(1, |count| count.get());
    let threads = if threads == 0 {
        available
    } else {
        threads.min(available)
    };

    // Each path uses a different number of random numbers. Find where each thread's first path starts,
    // so every path gets the same numbers as it would on one thread.
    let share = paths.div_ceil(threads);
    let mut random = SeededRandom::new(seed);
    let mut jobs = Vec::new();
    for first in (0..paths).step_by(share) {
        jobs.push((random, share.min(paths - first)));
        if first + share < paths {
            (0..share).for_each(|_| walk.skip(&mut random));
        }
    }
    let walk = &walk;
    let parts: Vec<(Vec<f64>, Vec<f64>)> = thread::scope(|scope| {
        let running: Vec<_> = jobs
            .into_iter()
            .map(|(random, count)| scope.spawn(move || walk.run(random, count)))
            .collect();
        running
            .into_iter()
            .map(|job| job.join().expect("a scenario thread stopped"))
            .collect()
    });

    let copy_day = |step: usize, into: &mut Vec<f64>| {
        into.clear();
        for (totals, drops) in &parts {
            into.extend_from_slice(&totals[step * drops.len()..(step + 1) * drops.len()]);
        }
    };
    let mut wanted: Vec<usize> = LEVELS
        .iter()
        .flat_map(|&p| {
            let (low, high, _) = quantile_position(paths, p);
            [low, high]
        })
        .collect();
    wanted.sort_unstable();
    wanted.dedup();

    let mut bands = vec![
        Band {
            p5: 1.0,
            p25: 1.0,
            p50: 1.0,
            p75: 1.0,
            p95: 1.0
        };
        horizon + 1
    ];
    let days = horizon.div_ceil(threads);
    thread::scope(|scope| {
        for (job, chunk) in bands[1..].chunks_mut(days).enumerate() {
            let (copy_day, wanted) = (&copy_day, &wanted);
            scope.spawn(move || {
                let mut values = Vec::with_capacity(paths);
                for (offset, out) in chunk.iter_mut().enumerate() {
                    copy_day(job * days + offset, &mut values);
                    *out = band(&mut values, wanted);
                }
            });
        }
    });

    let mut last = Vec::with_capacity(paths);
    copy_day(horizon - 1, &mut last);
    last.iter_mut().for_each(|value| *value = value.exp());
    let end = sorted(&last);
    let n = paths as f64;
    let tail = &end[..(n * 0.05).ceil() as usize];
    let deep = parts
        .iter()
        .flat_map(|(_, drops)| drops)
        .filter(|drop| 1.0 - drop.exp() >= 0.1)
        .count();
    Some(Scenarios {
        bands,
        paths,
        horizon,
        chance_of_loss: end.partition_point(|value| *value < 1.0) as f64 / n,
        chance_of_drawdown10: deep as f64 / n,
        var95: 1.0 - quantile(&end, 0.05),
        shortfall95: 1.0 - mean(tail),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn returns() -> Vec<f64> {
        let mut random = SeededRandom::new(3);
        (0..300).map(|_| (random.next_f64() - 0.5) * 0.04).collect()
    }

    #[test]
    fn thread_count_does_not_change_the_result() {
        for (horizon, paths) in [(1, 1), (5, 7), (40, 1003)] {
            let options = ScenarioOptions {
                paths,
                threads: 1,
                ..ScenarioOptions::new(horizon)
            };
            let one = bootstrap_paths(&returns(), &options).unwrap();
            for threads in [0, 2, 3, 5, 64] {
                assert_eq!(
                    bootstrap_paths(&returns(), &ScenarioOptions { threads, ..options }).unwrap(),
                    one
                );
            }
        }
    }

    #[test]
    fn refuses_bad_or_very_large_requests() {
        let good = ScenarioOptions::new(10);
        let bad = [
            ScenarioOptions { horizon: 0, ..good },
            ScenarioOptions { paths: 0, ..good },
            ScenarioOptions {
                paths: MAX_VALUES,
                ..good
            },
            ScenarioOptions {
                paths: usize::MAX,
                ..good
            },
            ScenarioOptions {
                block_length: 0.0,
                ..good
            },
            ScenarioOptions {
                block_length: f64::NAN,
                ..good
            },
        ];
        for options in bad {
            assert!(
                bootstrap_paths(&returns(), &options).is_none(),
                "{options:?}"
            );
        }
        let mut broken = returns();
        broken[4] = f64::NAN;
        assert!(bootstrap_paths(&broken, &good).is_none());
        assert!(bootstrap_paths(&returns()[..99], &good).is_none());
    }
}
