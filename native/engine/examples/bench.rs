//! Times the Rust engine on the same prices as `tests/engine/bench.ts`.
#[path = "../tests/common/mod.rs"]
mod common;

use monify_engine::correlation::correlation_matrix;
use monify_engine::data::{Day, History, log_returns};
use monify_engine::pairs::pair_analysis;
use monify_engine::risk::backtest_var;
use monify_engine::scenarios::{ScenarioOptions, bootstrap_paths};
use monify_engine::volatility::{CONE_WINDOWS, VolModel, vol_cone};
use std::hint::black_box;
use std::time::Instant;

fn time<T>(name: &str, run: impl Fn() -> T) {
    for _ in 0..3 {
        black_box(run());
    }
    let mut times: Vec<f64> = (0..15)
        .map(|_| {
            let start = Instant::now();
            black_box(run());
            start.elapsed().as_secs_f64() * 1e3
        })
        .collect();
    times.sort_by(f64::total_cmp);
    println!("{name:<32} {:>10.3} ms", times[7]);
}

fn main() {
    let data = common::load().histories;
    let all: Vec<&History> = data.iter().collect();
    let bars = &data[0].bars;
    let returns = log_returns(bars);
    let days: Vec<Day> = bars[1..].iter().map(|bar| bar.day).collect();
    let small = ScenarioOptions::new(126);
    let large = ScenarioOptions {
        paths: 100_000,
        ..small
    };

    println!("Rust (middle of 15 runs)");
    time("Volatility cone", || {
        vol_cone(black_box(bars), &CONE_WINDOWS, VolModel::YangZhang)
    });
    time("VaR backtest", || {
        backtest_var(black_box(&returns), &days, 250, 0.05)
    });
    time("4,000 scenarios, 126 days", || {
        bootstrap_paths(black_box(&returns), &small)
    });
    time("100,000 scenarios, 126 days", || {
        bootstrap_paths(black_box(&returns), &large)
    });
    time("Pair test", || {
        pair_analysis(black_box(&data[0]), &data[1], 504)
    });
    time("Correlation, 12 stocks", || {
        correlation_matrix(black_box(&all), 252)
    });
    println!("One thread only");
    time("4,000 scenarios, 126 days", || {
        bootstrap_paths(
            black_box(&returns),
            &ScenarioOptions {
                threads: 1,
                ..small
            },
        )
    });
    time("100,000 scenarios, 126 days", || {
        bootstrap_paths(
            black_box(&returns),
            &ScenarioOptions {
                threads: 1,
                ..large
            },
        )
    });
}
