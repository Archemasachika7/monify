//! Checks that the Rust engine gives the same answers as `src/lib/quant.ts`.
//! `tests/engine/fixture.ts` creates the expected results, under the same names.
mod common;

use monify_engine::commands::{Command, Market, default_peer, parse_command};
use monify_engine::correlation::correlation_matrix;
use monify_engine::data::{Day, History, log_returns};
use monify_engine::math::norm_cdf;
use monify_engine::options::{OptionInput, OptionKind, black_scholes, implied_vol};
use monify_engine::pairs::{Verdict, ols, pair_analysis};
use monify_engine::risk::{backtest_var, distribution, kupiec, performance};
use monify_engine::scenarios::{ScenarioOptions, SeededRandom, bootstrap_paths};
use monify_engine::sessions::{TimedBar, completed_bars};
use monify_engine::treemap::treemap;
use monify_engine::volatility::{VolModel, rolling_vol, vol_cone, volatility};

type Results = Vec<(String, Vec<f64>)>;

const NONE: f64 = f64::NAN;

fn day(value: Day) -> f64 {
    f64::from(value.number())
}

fn found(is_found: bool) -> f64 {
    if is_found { 1.0 } else { NONE }
}

fn results(data: &[History]) -> Results {
    let mut out: Results = Vec::new();
    let mut add = |name: String, values: Vec<f64>| out.push((name, values));
    let bars = &data[0].bars;
    let returns = log_returns(bars);

    let mut random = SeededRandom::new(u32::MAX);
    add("random".into(), (0..8).map(|_| random.next_f64()).collect());
    add(
        "norm_cdf".into(),
        [-6.0, -1.96, -0.1, 0.0, 0.1, 1.96, 6.0]
            .map(norm_cdf)
            .to_vec(),
    );
    add("log_returns".into(), returns.clone());

    let closes: Vec<f64> = bars.iter().map(|bar| bar.close).collect();
    let p = performance(&closes).expect("enough prices");
    add(
        "performance".into(),
        vec![
            p.total_return,
            p.max_drawdown,
            p.annual_vol,
            p.sharpe.unwrap_or(NONE),
        ],
    );

    // Midnight UTC on 5 March and 29 October, 2023 to 2027.
    let starts = [
        1677974400.0,
        1698537600.0,
        1709596800.0,
        1730160000.0,
        1741132800.0,
        1761696000.0,
        1772668800.0,
        1793232000.0,
        1804204800.0,
        1824768000.0,
    ];
    for (name, market) in [("IN", Market::India), ("US", Market::Us)] {
        let mut raw: Vec<TimedBar> = starts
            .iter()
            .flat_map(|start| {
                (0..560).map(move |i| {
                    let price = if i % 53 == 7 {
                        0.0
                    } else {
                        100.0 + f64::from(i)
                    };
                    let time = if i % 61 == 3 {
                        -1.0
                    } else {
                        start + f64::from(i) * 1800.0
                    };
                    TimedBar {
                        time,
                        open: price,
                        high: price,
                        low: price,
                        close: price,
                        volume: 1.0,
                    }
                })
            })
            .collect();
        raw.reverse();
        let kept = completed_bars(&raw, market, 1825389000.0);
        add(
            format!("completed.{name}"),
            kept.iter()
                .flat_map(|bar| [day(bar.day), bar.close])
                .collect(),
        );
    }

    let ids = [
        "yangZhang",
        "closeToClose",
        "ewma",
        "garmanKlass",
        "rogersSatchell",
        "parkinson",
    ];
    for (id, model) in ids.into_iter().zip(VolModel::ALL) {
        let windows = [2, 20, 60, 499, 500];
        add(
            format!("vol.{id}"),
            windows
                .map(|window| volatility(bars, window, model).unwrap_or(NONE))
                .to_vec(),
        );
        add(
            format!("rolling.{id}"),
            rolling_vol(bars, 30, model)
                .iter()
                .flat_map(|(at, value)| [day(*at), *value])
                .collect(),
        );
        add(
            format!("cone.{id}"),
            vol_cone(bars, &[10, 20, 40, 60, 90, 120, 480, 481], model)
                .iter()
                .flat_map(|r| {
                    [
                        r.window as f64,
                        r.now,
                        r.min,
                        r.q25,
                        r.median,
                        r.q75,
                        r.max,
                        r.percentile,
                    ]
                })
                .collect(),
        );
    }

    let d = distribution(&returns, 31).expect("enough returns");
    add(
        "distribution".into(),
        vec![
            d.n as f64,
            d.mean,
            d.sigma,
            d.skew,
            d.excess_kurtosis,
            d.beyond3 as f64,
            d.normal_beyond3,
            d.worst,
            d.best,
        ],
    );
    add(
        "distribution.bins".into(),
        d.bins
            .iter()
            .flat_map(|bin| [bin.from, bin.to, bin.count as f64, bin.normal])
            .collect(),
    );
    add(
        "distribution.none".into(),
        vec![
            found(distribution(&returns[..59], 31).is_some()),
            found(distribution(&[0.01; 80], 31).is_some()),
        ],
    );

    // JavaScript rounds halves up, unlike Rust's round().
    let rounded: Vec<f64> = returns
        .iter()
        .map(|value| (value * 200.0 + 0.5).floor() / 200.0)
        .collect();
    let days: Vec<Day> = bars[1..].iter().map(|bar| bar.day).collect();
    for (name, series, lookback, level) in [
        ("var", &returns, 250, 0.05),
        ("var.repeats", &rounded, 100, 0.1),
    ] {
        let test = backtest_var(series, &days, lookback, level).expect("enough returns");
        add(
            name.into(),
            vec![
                test.points.len() as f64,
                test.breaches as f64,
                test.expected,
                test.p_value,
            ],
        );
        let points = test.points.iter();
        add(
            format!("{name}.points"),
            points
                .flat_map(|p| [day(p.day), p.actual, p.limit, f64::from(u8::from(p.breach))])
                .collect(),
        );
    }
    add(
        "kupiec".into(),
        vec![
            kupiec(250, 0, 0.05),
            kupiec(250, 12, 0.05),
            kupiec(250, 40, 0.05),
            kupiec(60, 60, 0.05),
        ],
    );

    let runs = [
        ("standard", ScenarioOptions::new(126)),
        (
            "drift",
            ScenarioOptions {
                paths: 1001,
                block_length: 4.0,
                keep_drift: true,
                seed: 99,
                ..ScenarioOptions::new(20)
            },
        ),
        (
            "single",
            ScenarioOptions {
                paths: 1,
                ..ScenarioOptions::new(1)
            },
        ),
        (
            "everyDay",
            ScenarioOptions {
                paths: 333,
                block_length: 1.0,
                seed: u32::MAX,
                ..ScenarioOptions::new(15)
            },
        ),
    ];
    for (name, options) in runs {
        let s = bootstrap_paths(&returns, &options).expect("valid options");
        add(
            format!("scenarios.{name}"),
            vec![
                s.paths as f64,
                s.horizon as f64,
                s.chance_of_loss,
                s.chance_of_drawdown10,
                s.var95,
                s.shortfall95,
            ],
        );
        add(
            format!("scenarios.{name}.bands"),
            s.bands
                .iter()
                .flat_map(|b| [b.p5, b.p25, b.p50, b.p75, b.p95])
                .collect(),
        );
    }

    for (left, right, limit) in [
        (0, 1, 504),
        (2, 5, 504),
        (0, 3, 504),
        (7, 3, 200),
        (4, 8, 119),
        (4, 8, 118),
    ] {
        let name = format!("pair.{left}.{right}.{limit}");
        let pair = pair_analysis(&data[left], &data[right], limit);
        add(
            name.clone(),
            pair.as_ref().map_or(vec![NONE], |p| {
                vec![
                    p.z_scores.len() as f64,
                    day(p.z_scores[0].0),
                    day(p.z_scores[p.z_scores.len() - 1].0),
                    p.hedge_ratio,
                    p.correlation.unwrap_or(NONE),
                    p.t_stat,
                    p.critical.one,
                    p.critical.five,
                    p.critical.ten,
                    match p.verdict {
                        Verdict::Cointegrated => 0.0,
                        Verdict::Weak => 1.0,
                        Verdict::None => 2.0,
                    },
                    p.half_life.unwrap_or(NONE),
                ]
            }),
        );
        add(
            format!("{name}.z"),
            pair.map_or(vec![NONE], |p| {
                p.z_scores.iter().map(|point| point.1).collect()
            }),
        );
    }
    add(
        "pair.same".into(),
        vec![found(pair_analysis(&data[0], &data[0], 504).is_some())],
    );
    add(
        "ols.none".into(),
        vec![
            found(ols(&[&[1.0, 2.0, 3.0], &[2.0, 4.0, 6.0]], &[1.0, 2.0, 3.0]).is_some()),
            found(ols(&[&[1.0]], &[1.0]).is_some()),
        ],
    );

    for (name, count, limit) in [("all", 12, 252), ("two", 2, 100), ("none", 2, 39)] {
        let chosen: Vec<&History> = data[..count].iter().collect();
        let c = correlation_matrix(&chosen, limit);
        add(
            format!("correlation.{name}"),
            c.as_ref().map_or(vec![NONE], |c| {
                let mut values = vec![c.average, c.sessions as f64, day(c.from), day(c.to)];
                values.extend(c.order.iter().map(|&index| index as f64));
                values
            }),
        );
        add(
            format!("correlation.{name}.matrix"),
            c.map_or(vec![NONE], |c| c.matrix.concat()),
        );
    }

    let option = |spot, strike, days, vol, rate| OptionInput {
        spot,
        strike,
        days,
        vol,
        rate,
        kind: OptionKind::Call,
    };
    let inputs = [
        option(100.0, 100.0, 30.0, 0.2, 0.06),
        option(80.0, 120.0, 365.0, 0.55, -0.01),
        option(2500.0, 2400.0, 1.0, 0.15, 0.0),
        option(100.0, 100.0, 0.0, 0.2, 0.06),
    ];
    let kinds = [("call", OptionKind::Call), ("put", OptionKind::Put)];
    for (i, input) in inputs.iter().enumerate() {
        for (name, kind) in kinds {
            let value = black_scholes(&OptionInput { kind, ..*input });
            add(
                format!("option.{i}.{name}"),
                value.map_or(vec![NONE], |v| {
                    vec![
                        v.price,
                        v.delta,
                        v.gamma,
                        v.vega,
                        v.theta,
                        v.rho,
                        v.chance_in_money,
                    ]
                }),
            );
        }
    }
    add(
        "implied".into(),
        [0.5, 3.0, 12.0, 1000.0]
            .iter()
            .flat_map(|&price| {
                kinds.map(|(_, kind)| {
                    implied_vol(price, &OptionInput { kind, ..inputs[0] }).unwrap_or(NONE)
                })
            })
            .collect(),
    );

    let sizes = [6.0, 6.0, 4.0, 3.0, 2.0, 2.0, 1.0, 0.0, -5.0, 0.01];
    for (width, height) in [(600.0, 400.0), (90.0, 700.0), (0.0, 10.0)] {
        add(
            format!("treemap.{width}"),
            treemap(&sizes, width, height)
                .iter()
                .flat_map(|t| [t.index as f64, t.x, t.y, t.w, t.h])
                .collect(),
        );
    }
    out
}

#[test]
fn commands_match_typescript() {
    let lines = common::load().text;
    assert!(lines.len() > 50);
    for [kind, input, want] in &lines {
        let or_dash = |value: Option<String>| value.unwrap_or_else(|| "-".into());
        let got = match kind.as_str() {
            "peer" => default_peer(input).to_string(),
            "command" => match parse_command(input) {
                Err(message) => format!("error {message}"),
                Ok(Command::Help) => "help".into(),
                Ok(Command::Layout(panes)) => format!("layout {panes}"),
                Ok(Command::Link { code, symbol }) => format!("link {code} {}", or_dash(symbol)),
                Ok(Command::Panel { code, symbol, peer }) => {
                    format!(
                        "panel {} {} {}",
                        code.unwrap_or("-"),
                        or_dash(symbol),
                        or_dash(peer)
                    )
                }
            },
            other => panic!("unknown line: {other}"),
        };
        assert_eq!(&got, want, "{kind}: {input}");
    }
    println!("{} commands and pair choices match", lines.len());
}

#[test]
fn matches_typescript() {
    let fixture = common::load();
    assert_eq!(fixture.histories.len(), 12);
    let ours = results(&fixture.histories);
    let names = |list: &Results| {
        list.iter()
            .map(|(name, _)| name.clone())
            .collect::<Vec<_>>()
    };
    assert_eq!(names(&ours), names(&fixture.wanted));

    let (mut compared, mut largest, mut largest_at) = (0, 0.0_f64, String::new());
    for ((name, got), (_, want)) in ours.iter().zip(&fixture.wanted) {
        assert_eq!(got.len(), want.len(), "{name}: wrong number of values");
        for (i, (a, b)) in got.iter().zip(want).enumerate() {
            compared += 1;
            if a.is_nan() && b.is_nan() {
                continue;
            }
            let gap = (a - b).abs();
            assert!(
                gap <= 1e-11 + 1e-9 * b.abs(),
                "{name}[{i}]: Rust {a}, TypeScript {b}"
            );
            if gap / b.abs().max(1.0) > largest {
                largest = gap / b.abs().max(1.0);
                largest_at = format!("{name}[{i}]");
            }
        }
    }
    println!(
        "{compared} values match in {} groups. Largest scaled difference: {largest:e} at {largest_at}",
        ours.len()
    );
}
