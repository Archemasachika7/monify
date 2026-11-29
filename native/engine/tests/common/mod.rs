//! Reads the made-up prices and expected results in `parity.txt`.
use monify_engine::data::{Bar, Day, History};

pub struct Fixture {
    pub histories: Vec<History>,
    /// Each result's name and values. A missing value is stored as NaN.
    #[allow(dead_code)] // the speed test only needs the prices
    pub wanted: Vec<(String, Vec<f64>)>,
    /// Each line's type, input and expected text.
    #[allow(dead_code)]
    pub text: Vec<[String; 3]>,
}

pub fn load() -> Fixture {
    let mut histories: Vec<History> = Vec::new();
    let mut wanted = Vec::new();
    let mut text = Vec::new();
    for line in include_str!("../parity.txt").lines() {
        if let [kind, input, result] = line.split('\t').collect::<Vec<_>>()[..] {
            text.push([kind.into(), input.into(), result.into()]);
            continue;
        }
        let parts: Vec<&str> = line.split(' ').collect();
        let number = |text: &str| -> f64 {
            text.parse()
                .unwrap_or_else(|_| panic!("not a number: {text}"))
        };
        match parts[0] {
            "bar" => {
                let symbol = parts[1];
                if histories
                    .last()
                    .is_none_or(|history| history.symbol != symbol)
                {
                    histories.push(History {
                        symbol: symbol.into(),
                        bars: Vec::new(),
                    });
                }
                histories
                    .last_mut()
                    .expect("a history was just added")
                    .bars
                    .push(Bar {
                        day: Day::parse(parts[2]).expect("a real date"),
                        open: number(parts[3]),
                        high: number(parts[4]),
                        low: number(parts[5]),
                        close: number(parts[6]),
                        volume: 1.0,
                    });
            }
            "want" => {
                let values = parts[2..].iter().map(|text| {
                    if *text == "null" {
                        f64::NAN
                    } else {
                        number(text)
                    }
                });
                wanted.push((parts[1].to_string(), values.collect()));
            }
            _ => {}
        }
    }
    Fixture {
        histories,
        wanted,
        text,
    }
}
