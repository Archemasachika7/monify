//! The opening trip, "What is money?": the web landing's 3D market, drawn natively with the same shaders.
//! About 2,000 printed blocks rebuild themselves at each of seven stops while the camera travels between
//! them. Ported from `src/components/landing/marketWorld.ts` and `LandingJourney.tsx`; keep the two in step.
//! Every number in it is made up.
// OpenGL calls through glow are unsafe by nature. They are kept to the GL pass below.
#![allow(unsafe_code)]
use crate::theme;
use eframe::egui::{
    self, Align2, Area, Color32, Context, CornerRadius, FontId, Id, Key, Order, Pos2, Rect, Sense,
    Stroke, StrokeKind, Ui, pos2, text::LayoutJob, vec2,
};
use eframe::egui_glow;
use eframe::glow::{self, HasContext};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

type V3 = [f32; 3];

// ---------------------------------------------------------------------------------------------------------
// The world: block formations, the camera path and the labels. Same numbers as marketWorld.ts.

const COLUMNS: usize = 44;
const ROWS: usize = 45;
const COUNT: usize = COLUMNS * ROWS;
const FLOATS: usize = 9;
/// How far apart the stops are. The camera travels along negative z.
const GAP: f32 = 78.0;
fn stop_z(stop: usize) -> f32 {
    -GAP * stop as f32
}

const fn rgb(hex: u32) -> V3 {
    [
        ((hex >> 16) & 255) as f32 / 255.0,
        ((hex >> 8) & 255) as f32 / 255.0,
        (hex & 255) as f32 / 255.0,
    ]
}
// The backgrounds take their names from the RBI's base colours for rupee notes. The exact shades are our
// own, and no note's design is used. Red is only for losses.
const INK: V3 = rgb(0x2b1710);
const CHOCOLATE: V3 = rgb(0x4a2a1d);
const BARK: V3 = rgb(0x8a5638);
const LIME: V3 = rgb(0xdfe650);
const LAVENDER: V3 = rgb(0xc5aaf2);
const BLUE: V3 = rgb(0x35b4f0);
const YELLOW: V3 = rgb(0xffc91f);
const MAGENTA: V3 = rgb(0xb5135f);
const PAPER: V3 = rgb(0xfdfdf6);
const LOSS: V3 = rgb(0xe5322d);
/// The background colour at each stop.
const STOCK: [V3; 7] = [LIME, LAVENDER, BLUE, CHOCOLATE, YELLOW, LAVENDER, MAGENTA];

fn clamp01(v: f32) -> f32 {
    v.clamp(0.0, 1.0)
}
fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
fn mix3(a: V3, b: V3, t: f32) -> V3 {
    [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
}
fn smooth(t: f32) -> f32 {
    t * t * (3.0 - 2.0 * t)
}
fn unit(a: V3) -> V3 {
    let length = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt();
    let length = if length == 0.0 { 1.0 } else { length };
    [a[0] / length, a[1] / length, a[2] / length]
}
fn minus(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: V3, b: V3) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn curve(a: V3, via: V3, b: V3, t: f32) -> V3 {
    mix3(mix3(a, via, t), mix3(via, b, t), t)
}

/// Repeatable random numbers (mulberry32), so the market looks the same every time, as on the web.
fn random(seed: u32) -> impl FnMut() -> f32 {
    let mut s = seed;
    move || {
        s = s.wrapping_add(0x6d2b_79f5);
        let mut t = (s ^ (s >> 15)).wrapping_mul(1 | s);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        ((t ^ (t >> 14)) as f64 / 4_294_967_296.0) as f32
    }
}

#[derive(Clone, Copy)]
struct Block {
    at: V3,
    size: V3,
    color: V3,
}

/// A bar that stands on (or hangs from) a floor.
fn bar(x: f32, floor: f32, z: f32, height: f32, width: f32, depth: f32, color: V3) -> Block {
    Block {
        at: [x, floor + height / 2.0, z],
        size: [width, height.abs().max(0.06), depth],
        color,
    }
}

struct Tree<R: FnMut() -> f32> {
    next: R,
    blocks: Vec<Block>,
    tips: Vec<V3>,
}

impl<R: FnMut() -> f32> Tree<R> {
    fn grow(&mut self, from: V3, heading: V3, length: f32, width: f32, depth: u32) {
        let steps = (length / (width * 0.62)).round().max(2.0) as usize;
        let mut at = from;
        let mut aim = heading;
        for i in 0..steps {
            let w = width * (1.0 - (0.32 * i as f32) / steps as f32);
            let s = steps as f32;
            at = [
                at[0] + aim[0] * length / s,
                at[1] + aim[1] * length / s,
                at[2] + aim[2] * length / s,
            ];
            let x = aim[0] + ((self.next)() - 0.5) * 0.13;
            let z = aim[2] + ((self.next)() - 0.5) * 0.13;
            aim = unit([x, aim[1] + 0.02, z]);
            self.blocks.push(Block {
                at,
                size: [w, w, w],
                color: BARK,
            });
        }
        if depth == 0 {
            self.tips.push(at);
            return;
        }
        let branches = if depth == 3 { 5 } else { 3 };
        let turn = (self.next)() * std::f32::consts::PI;
        for i in 0..branches {
            let angle = turn + (i as f32 / branches as f32) * std::f32::consts::TAU;
            let spread = if depth == 3 { 0.95 } else { 0.8 };
            let way = unit([
                aim[0] * 0.5 + angle.cos() * spread,
                aim[1] * 0.8 + 0.12,
                aim[2] * 0.5 + angle.sin() * spread,
            ]);
            self.grow(at, way, length * 0.6, width * 0.58, depth - 1);
        }
    }
}

/// A tree with leaves like blank notes. Wood uses some of the blocks, and leaves use the rest.
fn money_tree(z: f32) -> Vec<Block> {
    let mut tree = Tree {
        next: random(20),
        blocks: Vec::new(),
        tips: Vec::new(),
    };
    tree.grow([0.0, -13.0, z], [0.05, 1.0, 0.0], 11.5, 2.5, 3);
    for i in 0..4 {
        let angle = 0.5 + i as f32 * std::f32::consts::FRAC_PI_2;
        tree.grow(
            [0.0, -12.4, z],
            unit([angle.cos(), -0.16, angle.sin()]),
            4.4,
            1.25,
            0,
        );
        // Roots do not grow leaves.
        tree.tips.pop();
    }
    let leaves = [PAPER, PAPER, MAGENTA, BLUE, LAVENDER, YELLOW];
    let Tree {
        mut next,
        mut blocks,
        tips,
    } = tree;
    while blocks.len() < COUNT {
        let color = leaves[(next() * leaves.len() as f32) as usize];
        let angle = next() * std::f32::consts::TAU;
        // A few leaves have already fallen.
        if next() < 0.09 {
            let reach = 3.0 + next() * 17.0;
            blocks.push(Block {
                at: [angle.cos() * reach, -13.2, z + angle.sin() * reach],
                size: [1.5, 0.14, 0.78],
                color,
            });
            continue;
        }
        let tip = tips[(next() * tips.len() as f32) as usize];
        let up = next() * 2.0 - 1.0;
        let reach = 3.1 * next().cbrt();
        let side = (1.0 - up * up).sqrt() * reach;
        let size = if next() < 0.5 {
            [1.5, 0.14, 0.78]
        } else {
            [0.78, 1.5, 0.14]
        };
        blocks.push(Block {
            at: [
                tip[0] + angle.cos() * side,
                tip[1] + up * reach,
                tip[2] + angle.sin() * side,
            ],
            size,
            color,
        });
    }
    blocks
}

/// Rows of candlestick charts, one behind another, with a valley to fly along.
fn canyon(z: f32) -> Vec<Block> {
    let mut next = random(7);
    let mut blocks = Vec::new();
    let rows = 15;
    let candles = COUNT / 2 / rows;
    for row in 0..rows {
        let mut price = next() * 3.0;
        for i in 0..candles {
            let x = (i as f32 - (candles as f32 - 1.0) / 2.0) * 1.75;
            let open = price;
            price += (next() - 0.46) * 6.4;
            price *= 0.93;
            let close = price;
            let side = x.abs() / 56.0;
            let ground = -9.0
                + 30.0 * side.powf(1.5)
                + (i as f32 * 0.21 + row as f32 * 0.8).sin() * 3.0 * side;
            let low = open.min(close);
            let height = (close - open).abs().max(0.45);
            let color = if close >= open {
                if next() < 0.5 { LIME } else { PAPER }
            } else if next() < 0.6 {
                BARK
            } else {
                MAGENTA
            };
            let depth = z + 15.0 - row as f32 * 5.5;
            blocks.push(Block {
                at: [x, ground + low + height / 2.0, depth],
                size: [1.15, height, 1.15],
                color,
            });
            let wick = height + 1.0 + next() * 2.6;
            let y = ground + low + height / 2.0 + (next() - 0.5) * 0.9;
            blocks.push(Block {
                at: [x, y, depth],
                size: [0.17, wick, 0.17],
                color,
            });
        }
    }
    blocks
}

/// An order book: buyers on the left, sellers on the right, and the gap between them.
fn order_book(z: f32) -> Vec<Block> {
    let mut blocks = Vec::new();
    for row in 0..ROWS {
        for column in 0..COLUMNS {
            let buy = column < COLUMNS / 2;
            let level = if buy {
                COLUMNS / 2 - 1 - column
            } else {
                column - COLUMNS / 2
            } as f32;
            let x = if buy { -1.0 } else { 1.0 } * (1.9 + level * 1.02);
            let wave = 1.0 + 0.16 * (row as f32 * 0.34 + if buy { 0.0 } else { 1.9 }).sin();
            // Steps, because an order book only changes at each price.
            let height = 0.5 + 0.34 * ((level / 2.0).floor() * 2.0).powf(1.18) * wave;
            let color = if buy {
                mix3(LIME, YELLOW, clamp01(level / 20.0))
            } else {
                mix3(PAPER, LAVENDER, clamp01(level / 20.0))
            };
            let depth = z + (row as f32 - ROWS as f32 / 2.0) * 1.1;
            blocks.push(bar(x, -5.0, depth, height, 0.86, 0.92, color));
        }
    }
    blocks
}

/// Height of the volatility surface. Nearer dates and prices far from today's price stand higher.
fn risk_at(days: f32, strike: f32) -> f32 {
    let near = (-2.6 * days).exp();
    1.6 + 9.0 * strike * strike * (0.22 + 0.78 * near) + 3.2 * near - 1.5 * strike * (0.4 + near)
}
const RISK_WIDTH: f32 = (COLUMNS - 1) as f32 * 0.95;
const RISK_DEPTH: f32 = (ROWS - 1) as f32 * 0.95;
fn risk_spot(days: f32, strike: f32) -> V3 {
    [
        (days - 0.5) * RISK_WIDTH,
        -4.4 + risk_at(days, strike),
        (strike / 2.0) * RISK_DEPTH,
    ]
}

fn volatility(z: f32) -> Vec<Block> {
    let mut blocks = Vec::new();
    for row in 0..ROWS {
        for column in 0..COLUMNS {
            let days = column as f32 / (COLUMNS - 1) as f32;
            let strike = (row as f32 / (ROWS - 1) as f32) * 2.0 - 1.0;
            let height = risk_at(days, strike);
            let color = if height < 4.5 {
                mix3(LAVENDER, YELLOW, clamp01((height - 0.8) / 3.7))
            } else {
                mix3(YELLOW, PAPER, clamp01((height - 4.5) / 6.0))
            };
            let x = (column as f32 - (COLUMNS - 1) as f32 / 2.0) * 0.95;
            let depth = z + (row as f32 - (ROWS - 1) as f32 / 2.0) * 0.95;
            blocks.push(bar(x, -5.0, depth, height, 0.8, 0.8, color));
        }
    }
    blocks
}

const IDEA: [f32; 26] = [
    100.0, 100.8, 102.2, 103.4, 102.9, 104.1, 105.6, 106.9, 106.1, 107.8, 105.0, 101.2, 97.6, 94.3,
    92.8, 94.1, 96.7, 98.2, 99.9, 101.4, 102.8, 102.1, 103.0, 103.6, 102.9, 104.3,
];
const HOLD_PATH: [f32; 26] = [
    100.0, 101.2, 102.6, 102.1, 103.9, 105.2, 104.6, 106.4, 108.1, 109.0, 107.2, 104.8, 102.1,
    100.4, 98.9, 99.6, 101.5, 103.1, 102.6, 104.9, 106.8, 108.2, 107.5, 108.4, 109.1, 109.6,
];
/// The idea's worst fall runs between these two points.
const PEAK: usize = 9;
const TROUGH: usize = 14;
const FLOOR: f32 = 90.0;
const TEST_SCALE: f32 = 0.72;
fn test_x(i: f32) -> f32 {
    (i / (IDEA.len() - 1) as f32 - 0.5) * 46.0
}

/// Two results as walls: the idea in front, and buy and hold behind it.
fn backtest(z: f32) -> Vec<Block> {
    let mut blocks = Vec::new();
    let across = 90;
    let deep = COUNT / 2 / across;
    for (values, offset, is_idea) in [(&IDEA, 7.5, true), (&HOLD_PATH, -7.5, false)] {
        for row in 0..deep {
            for column in 0..across {
                let i = (column as f32 / (across - 1) as f32) * (values.len() - 1) as f32;
                let left = (i.floor() as usize).min(values.len() - 2);
                let value = mix(values[left], values[left + 1], i - left as f32);
                let falling = is_idea && i >= PEAK as f32 && i <= TROUGH as f32;
                let color = if falling {
                    LOSS
                } else if is_idea {
                    BLUE
                } else {
                    PAPER
                };
                let depth = z + offset + (row as f32 - (deep - 1) as f32 / 2.0) * 0.54;
                let height = (value - FLOOR) * TEST_SCALE;
                blocks.push(bar(test_x(i), -5.0, depth, height, 0.52, 0.5, color));
            }
        }
    }
    blocks
}

fn growth(bet: f32, win: f32) -> f32 {
    win * (1.0 + bet).ln() + (1.0 - win) * (1.0 - bet).ln()
}
const MAX_BET: f32 = 0.55;
const LOW_WIN: f32 = 0.52;
const HIGH_WIN: f32 = 0.7;
const GROWTH_SCALE: f32 = 62.0;
fn bet_x(bet: f32) -> f32 {
    (bet / MAX_BET - 0.5) * 42.0
}
fn win_z(win: f32) -> f32 {
    ((win - LOW_WIN) / (HIGH_WIN - LOW_WIN) - 0.5) * -40.0
}

/// Long-run growth for each bet size and chance of winning. Bets that lose over time hang below the
/// floor, in red.
fn bet_sizes(z: f32) -> Vec<Block> {
    let mut blocks = Vec::new();
    for row in 0..ROWS {
        for column in 0..COLUMNS {
            let bet = (column as f32 / (COLUMNS - 1) as f32) * MAX_BET;
            let win = mix(LOW_WIN, HIGH_WIN, row as f32 / (ROWS - 1) as f32);
            let height = growth(bet, win) * GROWTH_SCALE;
            let color = if height < 0.0 {
                LOSS
            } else {
                mix3(YELLOW, PAPER, clamp01(height / 4.6))
            };
            blocks.push(bar(
                bet_x(bet),
                0.0,
                z + win_z(win),
                height,
                0.82,
                0.8,
                color,
            ));
        }
    }
    blocks
}

/// The logo's shapes, on its own 64-unit grid: two candles joined by a line.
fn in_logo(x: f64, y: f64) -> Option<V3> {
    if (14.0..=22.0).contains(&x) && (23.0..=44.0).contains(&y) {
        return Some(LIME);
    }
    if (42.0..=50.0).contains(&x) && (18.0..=41.0).contains(&y) {
        return Some(PAPER);
    }
    if (x - 18.0).abs() <= 1.25 && (17.0..=50.0).contains(&y) {
        return Some(PAPER);
    }
    if (x - 46.0).abs() <= 1.25 && (13.0..=47.0).contains(&y) {
        return Some(PAPER);
    }
    let points = [[18.0, 24.0], [31.0, 37.0], [46.0, 21.0]];
    for i in 0..2 {
        let [ax, ay] = points[i];
        let [bx, by] = points[i + 1];
        let along = (((x - ax) * (bx - ax) + (y - ay) * (by - ay))
            / ((bx - ax).powi(2) + (by - ay).powi(2)))
        .clamp(0.0, 1.0);
        let gap = (x - (ax + (bx - ax) * along)).hypot(y - (ay + (by - ay) * along));
        if gap <= 2.5 {
            return Some(PAPER);
        }
    }
    None
}

fn logo(z: f32) -> Vec<Block> {
    let step = 0.98;
    let size = 0.6;
    let mut blocks = Vec::new();
    let mut y = 12.0_f64;
    while y <= 52.0 {
        let mut x = 12.0_f64;
        while x <= 52.0 {
            if let Some(color) = in_logo(x, y) {
                for layer in 0..3 {
                    if blocks.len() >= COUNT {
                        break;
                    }
                    blocks.push(Block {
                        at: [
                            (x as f32 - 32.0) * size,
                            (32.0 - y as f32) * size,
                            z + (1.0 - layer as f32) * step as f32 * size,
                        ],
                        size: [size * 0.9; 3],
                        color,
                    });
                }
            }
            x += step;
        }
        y += step;
    }
    // The rest become a quiet floor of small blocks, so the logo still has depth around it.
    let mut next = random(31);
    while blocks.len() < COUNT {
        let angle = next() * std::f32::consts::TAU;
        let reach = 17.0 + next() * 34.0;
        let height = 0.3 + next() * 2.2;
        let color = if next() < 0.3 { YELLOW } else { BARK };
        blocks.push(bar(
            angle.cos() * reach,
            -13.0,
            z + angle.sin() * reach * 0.8 - 8.0,
            height,
            0.7,
            0.7,
            color,
        ));
    }
    blocks
}

const FORMATIONS: [fn(f32) -> Vec<Block>; 7] = [
    money_tree, canyon, order_book, volatility, backtest, bet_sizes, logo,
];
const LAST_STOP: usize = FORMATIONS.len() - 1;

/// Where the camera is at each stop and what it looks at, measured from that stop.
const VIEWS: [(V3, V3); 7] = [
    ([-10.0, -5.0, 43.0], [0.0, -0.5, 0.0]),
    ([-3.0, 3.5, 40.0], [1.0, 1.5, -10.0]),
    ([-12.0, 24.0, 56.0], [0.0, 1.0, 0.0]),
    ([-39.0, 31.0, 52.0], [0.0, -2.0, 0.0]),
    ([15.0, 21.0, 58.0], [0.0, 1.5, 0.0]),
    ([32.0, 20.0, 50.0], [0.0, -3.0, 0.0]),
    ([-11.0, 4.0, 41.0], [0.0, -0.5, 0.0]),
];

const WIN: f32 = 0.6;
const BEST: f32 = 2.0 * WIN - 1.0;
fn bet_at(bet: f32) -> V3 {
    [
        bet_x(bet),
        growth(bet, WIN) * GROWTH_SCALE + 0.8,
        win_z(WIN),
    ]
}
fn test_at(values: &[f32], i: usize, z: f32) -> V3 {
    [
        test_x(i as f32),
        -5.0 + (values[i] - FLOOR) * TEST_SCALE + 0.9,
        z,
    ]
}

/// The visitor's dot at each stop.
fn you(stop: usize) -> V3 {
    match stop {
        0 => [5.5, -12.2, 10.0],
        1 => [0.0, -5.5, 12.0],
        2 => [0.0, -2.6, 13.0],
        3 => risk_spot(0.22, 0.0),
        4 => test_at(&IDEA, TROUGH, 10.2),
        5 => bet_at(BEST),
        _ => [8.4, 7.6, 1.0],
    }
}

fn percent(v: f32) -> String {
    format!(
        "{}{:.1}%",
        if v > 0.0 { "+" } else { "−" },
        (v * 100.0).abs()
    )
}
fn gain(values: &[f32]) -> String {
    percent(values[values.len() - 1] / values[0] - 1.0)
}

/// Short labels that stay attached to points in the world. Their figures come from the numbers above.
fn labels() -> Vec<(usize, &'static str, Option<String>, V3)> {
    vec![
        (2, "Buyers", None, [-15.0, 7.5, 0.0]),
        (2, "Sellers", None, [15.0, 8.2, 0.0]),
        (2, "Your order", None, [0.0, -1.2, 13.0]),
        (3, "Sooner", None, risk_spot(0.03, 0.86)),
        (3, "Later", None, risk_spot(0.82, 0.86)),
        (4, "Your idea", Some(gain(&IDEA)), test_at(&IDEA, 21, 10.2)),
        (
            4,
            "Buy and hold",
            Some(gain(&HOLD_PATH)),
            test_at(&HOLD_PATH, 9, -7.5),
        ),
        (
            4,
            "Worst fall",
            Some(percent(IDEA[TROUGH] / IDEA[PEAK] - 1.0)),
            [test_x(TROUGH as f32), 0.2, 10.2],
        ),
        (
            5,
            "Best bet",
            Some(format!("{}%", (BEST * 100.0).round())),
            [bet_x(BEST), 3.4, win_z(WIN)],
        ),
        (
            5,
            "Bet half: growth per bet",
            Some(percent(growth(0.5, WIN).exp() - 1.0)),
            [bet_x(0.5), -2.6, win_z(0.53)],
        ),
    ]
}

/// Everything one frame needs, worked out on the CPU so the words, labels and the GL pass agree.
#[derive(Clone, Copy)]
struct Shot {
    camera: [f32; 16],
    eye: V3,
    stop: usize,
    part: f32,
    stock: V3,
    intro: f32,
    pattern: f32,
    drawn: f32,
    zoom: f32,
    tilt: f32,
    narrow: bool,
    reach: f32,
    you: V3,
}

/// Step back on narrow screens, so the whole shape still fits. The fog moves back by the same amount.
fn step_back(width: f32, height: f32) -> f32 {
    let aspect = width / height;
    if width >= 1024.0 {
        (1.5 / aspect).max(1.0)
    } else {
        (1.22 / aspect.sqrt()).max(1.0)
    }
}

fn shot(time: f32, intro: f32, pointer: [f32; 2], width: f32, height: f32) -> Shot {
    let stop = (time.floor().max(0.0) as usize).min(LAST_STOP - 1);
    let part = clamp01(time - stop as f32);
    let ride = smooth(part);
    let rush = (part * std::f32::consts::PI).sin();
    let back = step_back(width, height);
    let pose = |stop: usize| {
        let (eye, target) = VIEWS[stop];
        let look = [target[0], target[1], target[2] + stop_z(stop)];
        let from = [
            look[0] + (eye[0] - target[0]) * back,
            look[1] + (eye[1] - target[1]) * back,
            look[2] + (eye[2] - target[2]) * back,
        ];
        (look, from)
    };
    let (look_a, eye_a) = pose(stop);
    let (look_b, eye_b) = pose(stop + 1);
    let mut eye = curve(eye_a, [0.0, 1.0, stop_z(stop) - 6.0], eye_b, ride);
    let target = curve(look_a, [0.0, 0.0, stop_z(stop + 1)], look_b, ride);
    // Moving the pointer shifts the view slightly. This stops while travelling.
    let calm = 1.0 - rush;
    eye[0] += pointer[0] * 2.4 * calm;
    eye[1] += pointer[1] * -1.3 * calm + (1.0 - intro) * 7.0;
    let roll = rush * 0.16 * if stop % 2 == 1 { -1.0 } else { 1.0 };
    let camera = aim(eye, target, roll, mix(0.8, 1.2, rush), width, height);

    // The background changes in the middle of each trip, when no words are showing.
    let turn = smooth(clamp01((part - 0.28) / 0.4));
    let stock = mix3(STOCK[stop], STOCK[stop + 1], turn);
    // The first stop starts close to the paper, then pulls back as its lines appear. The patterns
    // return at the end.
    let opening = if stop == 0 {
        1.0 - smooth(clamp01(part / 0.5))
    } else {
        0.0
    };
    let ending = if stop == LAST_STOP - 1 {
        smooth(clamp01((part - 0.6) / 0.4))
    } else {
        0.0
    };
    let unroll = 1.0 - (1.0 - intro).powi(3);
    let spot = |at: usize| {
        let p = you(at);
        [p[0], p[1], p[2] + stop_z(at)]
    };
    // The dot leads the way: it leaves early and waits at the next stop.
    let lead = smooth(clamp01(part * 1.25));
    let you = curve(
        spot(stop),
        [0.0, 0.5, mix(stop_z(stop), stop_z(stop + 1), 0.5)],
        spot(stop + 1),
        lead,
    );
    Shot {
        camera,
        eye,
        stop,
        part,
        stock,
        intro,
        pattern: opening.max(ending * 0.75),
        drawn: if stop == 0 { unroll } else { ending },
        zoom: if stop == 0 {
            mix(5.5, 1.0, unroll) * (1.0 + part * 1.6)
        } else {
            1.0
        },
        tilt: pointer[0] + pointer[1] * 0.5,
        narrow: width < 1024.0,
        reach: back,
        you,
    }
}

fn aim(eye: V3, target: V3, roll: f32, angle: f32, width: f32, height: f32) -> [f32; 16] {
    let z = unit(minus(eye, target));
    let x = unit(cross([roll.sin(), roll.cos(), 0.0], z));
    let y = cross(z, x);
    let f = 1.0 / (angle / 2.0).tan();
    let (near, far) = (0.5, 300.0);
    // Move the centre of the view beside the words, or above them on narrow screens.
    let (shift_x, shift_y) = if width >= 1024.0 {
        (0.36, -0.04)
    } else {
        (0.0, 0.42)
    };
    let view = [
        x[0],
        y[0],
        z[0],
        0.0,
        x[1],
        y[1],
        z[1],
        0.0,
        x[2],
        y[2],
        z[2],
        0.0,
        -dot(x, eye),
        -dot(y, eye),
        -dot(z, eye),
        1.0,
    ];
    let lens = [
        f * height / width,
        0.0,
        0.0,
        0.0,
        0.0,
        f,
        0.0,
        0.0,
        -shift_x,
        -shift_y,
        (far + near) / (near - far),
        -1.0,
        0.0,
        0.0,
        (2.0 * far * near) / (near - far),
        0.0,
    ];
    let mut camera = [0.0; 16];
    for column in 0..4 {
        for row in 0..4 {
            camera[column * 4 + row] = (0..4)
                .map(|k| lens[k * 4 + row] * view[column * 4 + k])
                .sum();
        }
    }
    camera
}

/// A point's place on screen, in points from the view's top left, or None behind the camera.
fn place(camera: &[f32; 16], at: V3, size: egui::Vec2) -> Option<(Pos2, f32)> {
    let [x, y, z] = at;
    let w = camera[3] * x + camera[7] * y + camera[11] * z + camera[15];
    if w <= 0.5 {
        return None;
    }
    let px = (camera[0] * x + camera[4] * y + camera[8] * z + camera[12]) / w;
    let py = (camera[1] * x + camera[5] * y + camera[9] * z + camera[13]) / w;
    Some((
        pos2((px * 0.5 + 0.5) * size.x, (0.5 - py * 0.5) * size.y),
        w,
    ))
}

// ---------------------------------------------------------------------------------------------------------
// The GL pass. The shaders are the web's, with one change: positions on screen are measured from the
// corner of the view (`origin`), because here the view is part of a larger window.

const VERTEX: &str = r"
precision highp float;
layout(location=0) in vec3 corner;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 seed;
layout(location=3) in vec3 atA;
layout(location=4) in vec3 sizeA;
layout(location=5) in vec3 colorA;
layout(location=6) in vec3 atB;
layout(location=7) in vec3 sizeB;
layout(location=8) in vec3 colorB;
uniform mat4 camera;
uniform vec3 eye;
uniform float change;
uniform float intro;
out vec3 tint;
out vec3 face;
out vec3 local;
out vec3 scale;
out float away;
void main() {
  float t = clamp(change * 1.55 - seed.x * .55, 0., 1.);
  t = t * t * (3. - 2. * t);
  float flight = sin(t * 3.14159265);
  vec3 at = mix(atA, atB, t);
  vec3 size = mix(sizeA, sizeB, t);
  float angle = seed.y * 6.2831853;
  vec2 ring = vec2(cos(angle), sin(angle)) * (11. + 15. * seed.z);
  at.xy = mix(at.xy, ring, flight * .92);
  size = mix(size, vec3(.34, .34, 3.4), flight * .8);
  float rise = clamp(intro * 1.7 - seed.x * .7, 0., 1.);
  rise = 1. - pow(1. - rise, 3.);
  at.y -= (1. - rise) * 9.;
  size *= rise;
  vec3 world = at + corner * size;
  tint = mix(colorA, colorB, t);
  face = normal;
  local = corner;
  scale = size;
  away = distance(world, eye);
  gl_Position = camera * vec4(world, 1.);
}";

const FRAGMENT: &str = r"
precision highp float;
in vec3 tint;
in vec3 face;
in vec3 local;
in vec3 scale;
in float away;
uniform vec3 stock;
uniform vec3 ink;
uniform float density;
uniform vec2 screen;
uniform vec2 origin;
uniform float narrow;
uniform float reach;
out vec4 result;
void main() {
  vec2 frag = gl_FragCoord.xy - origin;
  float shade = face.y > .5 ? 0. : face.z > .5 ? .26 : abs(face.x) > .5 ? .52 : .7;
  vec2 grid = mat2(.866, -.5, .5, .866) * frag / (4.6 * density);
  float radius = sqrt(shade / 3.14159);
  float soft = .9 / (4.6 * density) + .03;
  float dots = 1. - smoothstep(radius - soft, radius + soft, length(fract(grid) - .5));
  dots = shade < .01 ? 0. : mix(dots, shade, smoothstep(70. * reach, 110. * reach, away));
  vec3 color = mix(tint, tint * mix(ink, vec3(1.), .22), dots * .82);
  vec3 edge = (.5 - abs(local)) * scale + abs(face) * 9.;
  float near = min(edge.x, min(edge.y, edge.z));
  float line = 1. - smoothstep(.02, .02 + fwidth(near) * 1.3, near);
  color = mix(color, ink, line * .5 * (1. - smoothstep(18., 80. * reach, away)));
  color = mix(color, stock, smoothstep(56. * reach, 125. * reach, away));
  vec2 at = frag / screen;
  float clear = narrow > .5 ? smoothstep(.4, .6, at.y) : smoothstep(.31, .54, at.x);
  float keep = clear * smoothstep(1.5, 7., away);
  if (keep < .995 && length(fract(grid * .8) - .5) > .72 * sqrt(keep)) discard;
  result = vec4(color, 1.);
}";

const SHEET_VERTEX: &str = r"
void main() {
  vec2 at = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(at, 0., 1.);
}";

// An original sheet of paper in the style of a banknote. It is drawn from maths and copies no real note.
const SHEET_FRAGMENT: &str = r"
precision highp float;
uniform vec2 screen;
uniform vec2 origin;
uniform float density;
uniform vec3 stock;
uniform vec3 ink;
uniform float pattern;
uniform float drawn;
uniform float zoom;
uniform float tilt;
uniform float narrow;
out vec4 result;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
}
float stroke(float gap, float width) {
  float soft = fwidth(gap);
  return 1. - smoothstep(width, width + min(soft, width * 4.) + .0004, abs(gap));
}
void main() {
  vec2 frag = gl_FragCoord.xy - origin;
  float unit = min(screen.x, screen.y);
  vec2 center = narrow > .5 ? vec2(.5, .68) * screen : vec2(.67, .54) * screen;
  vec2 at = (frag - center) / unit / zoom;
  vec2 pulp = at * 210.;
  float grain = noise(pulp * vec2(.35, 1.)) * .6 + noise(pulp * 2.3) * .4;
  float mesh = sin(at.y * 520.) * .5 + .5;
  vec3 color = stock * (1. + (grain - .5) * .11 - mesh * .018);
  vec2 place = frag / screen;
  float calm = narrow > .5 ? smoothstep(.46, .54, place.y) : smoothstep(.36, .46, place.x);
  vec2 cells = at * 9.;
  vec2 cell = floor(cells);
  float pick = hash(cell + 4.);
  if (pick < .34) {
    float angle = hash(cell + 9.) * 6.2831853;
    vec2 f = fract(cells) - .5 - (vec2(hash(cell + 1.), hash(cell + 2.)) - .5) * .4;
    f = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * f;
    f.y += sin(f.x * 9. + pick * 20.) * .035;
    float fiber = stroke(f.y, .006) * step(abs(f.x), .17);
    vec3 dye = pick < .12 ? vec3(.04, .44, .72) : pick < .23 ? vec3(.71, .07, .37) : ink;
    color = mix(color, dye, fiber * mix(.12, .62, calm));
  }
  if (pattern > .003) {
    float r = length(at);
    float a = atan(at.y, at.x);
    float reach = (a / 6.2831853 + .5);
    float lines = 0.;
    for (int i = 0; i < 12; i++) {
      float turn = float(i) * .5235988;
      float ring = .36 + .058 * sin(a * 12. + turn) + .034 * sin(a * 5. - turn * 2.);
      lines = max(lines, stroke(r - ring, .0007));
      float inner = .185 + .036 * sin(a * 8. - turn) + .02 * sin(a * 16. + turn);
      lines = max(lines, stroke(r - inner, .0006));
    }
    lines *= smoothstep(reach - .04, reach, drawn * 1.08);
    float waves = 0.;
    for (int i = 0; i < 9; i++) {
      float turn = float(i) * .698;
      float wave = .043 * sin(at.x * 11. + turn) + .022 * sin(at.x * 27. - turn);
      waves = max(waves, stroke(abs(at.y) - .62 - wave, .0007));
    }
    if (narrow > .5) waves *= step(0., at.y);
    waves *= smoothstep(0., .1, drawn * 2.6 - (at.x + 1.3));
    color = mix(color, color * mix(ink, vec3(1.), .25), max(lines, waves) * pattern * .5);
    float threadX = at.x - (narrow > .5 ? .36 : .46);
    float thread = step(abs(threadX), .0085) * step(.36, fract(at.y * 5.2 + .2)) * step(1.2 - 2.4 * drawn, at.y);
    if (narrow > .5) thread *= step(-.42, at.y);
    float shift = .5 + .5 * sin(at.y * 7. + tilt * 3.2);
    vec3 foil = mix(vec3(.71, .07, .37), vec3(.04, .5, .82), shift);
    foil *= .86 + .28 * step(.5, fract((at.y + threadX) * 62.));
    color = mix(color, foil, thread * pattern * .92);
  }
  result = vec4(color, 1.);
}";

/// A unit cube: 36 points, each with its side's direction.
fn cube() -> Vec<f32> {
    let mut out = Vec::with_capacity(36 * 6);
    for axis in 0..3 {
        for side in [-1.0_f32, 1.0] {
            let (u, v) = ((axis + 1) % 3, (axis + 2) % 3);
            let mut corners = vec![
                [-1.0, -1.0],
                [1.0, -1.0],
                [1.0, 1.0],
                [-1.0, -1.0],
                [1.0, 1.0],
                [-1.0, 1.0],
            ];
            if side < 0.0 {
                corners.reverse();
            }
            for [a, b] in corners {
                let mut point = [0.0_f32; 3];
                let mut normal = [0.0_f32; 3];
                point[axis] = side / 2.0;
                point[u] = a / 2.0;
                point[v] = b / 2.0;
                normal[axis] = side;
                out.extend_from_slice(&point);
                out.extend_from_slice(&normal);
            }
        }
    }
    out
}

fn bytes(values: &[f32]) -> Vec<u8> {
    values.iter().flat_map(|v| v.to_ne_bytes()).collect()
}

struct Gl {
    blocks: glow::Program,
    sheet: glow::Program,
    scene: glow::VertexArray,
    empty: glow::VertexArray,
    formations: Vec<glow::Buffer>,
    bound: Option<usize>,
}

enum State {
    Untried,
    Ready(Gl),
    Failed,
}

// GL objects belong to the window's one context, so they live here and are made on first use.
static STATE: Mutex<State> = Mutex::new(State::Untried);
static FAILED: AtomicBool = AtomicBool::new(false);

/// True once the GPU has refused the 3D view. The app then shows the flat intro instead.
pub fn failed() -> bool {
    FAILED.load(Ordering::Relaxed)
}

unsafe fn program(
    gl: &glow::Context,
    es: bool,
    vertex: &str,
    fragment: &str,
) -> Result<glow::Program, String> {
    unsafe {
        let header = if es {
            "#version 300 es\n"
        } else {
            "#version 330 core\n"
        };
        let made = gl.create_program()?;
        let mut shaders = Vec::new();
        for (kind, source) in [
            (glow::VERTEX_SHADER, vertex),
            (glow::FRAGMENT_SHADER, fragment),
        ] {
            let shader = gl.create_shader(kind)?;
            gl.shader_source(shader, &format!("{header}{source}"));
            gl.compile_shader(shader);
            if !gl.get_shader_compile_status(shader) {
                return Err(gl.get_shader_info_log(shader));
            }
            gl.attach_shader(made, shader);
            shaders.push(shader);
        }
        gl.link_program(made);
        for shader in shaders {
            gl.detach_shader(made, shader);
            gl.delete_shader(shader);
        }
        if !gl.get_program_link_status(made) {
            return Err(gl.get_program_info_log(made));
        }
        Ok(made)
    }
}

impl Gl {
    unsafe fn new(gl: &glow::Context) -> Result<Self, String> {
        let version = gl.version();
        let es = version.is_embedded;
        let enough = if es {
            version.major >= 3
        } else {
            (version.major, version.minor) >= (3, 3)
        };
        if !enough {
            return Err(format!(
                "OpenGL {}.{} is too old for the 3D view.",
                version.major, version.minor
            ));
        }
        unsafe {
            let blocks = program(gl, es, VERTEX, FRAGMENT)?;
            let sheet = program(gl, es, SHEET_VERTEX, SHEET_FRAGMENT)?;
            let buffer = |data: &[f32]| -> Result<glow::Buffer, String> {
                let made = gl.create_buffer()?;
                gl.bind_buffer(glow::ARRAY_BUFFER, Some(made));
                gl.buffer_data_u8_slice(glow::ARRAY_BUFFER, &bytes(data), glow::STATIC_DRAW);
                Ok(made)
            };
            let scene = gl.create_vertex_array()?;
            let empty = gl.create_vertex_array()?;
            gl.bind_vertex_array(Some(scene));
            buffer(&cube())?;
            for (place, offset) in [(0, 0), (1, 12)] {
                gl.enable_vertex_attrib_array(place);
                gl.vertex_attrib_pointer_f32(place, 3, glow::FLOAT, false, 24, offset);
            }
            let mut next = random(99);
            let seeds: Vec<f32> = (0..COUNT * 3).map(|_| next()).collect();
            buffer(&seeds)?;
            gl.enable_vertex_attrib_array(2);
            gl.vertex_attrib_pointer_f32(2, 3, glow::FLOAT, false, 0, 0);
            gl.vertex_attrib_divisor(2, 1);
            let mut formations = Vec::new();
            for (stop, build) in FORMATIONS.iter().enumerate() {
                let data: Vec<f32> = build(stop_z(stop))
                    .into_iter()
                    .take(COUNT)
                    .flat_map(|b| [b.at, b.size, b.color].into_iter().flatten())
                    .collect();
                formations.push(buffer(&data)?);
            }
            for place in 3..=8 {
                gl.enable_vertex_attrib_array(place);
                gl.vertex_attrib_divisor(place, 1);
            }
            gl.bind_vertex_array(None);
            Ok(Self {
                blocks,
                sheet,
                scene,
                empty,
                formations,
                bound: None,
            })
        }
    }

    unsafe fn bind(&mut self, gl: &glow::Context, stop: usize) {
        if self.bound == Some(stop) {
            return;
        }
        self.bound = Some(stop);
        unsafe {
            for (from, first) in [(stop, 3), (stop + 1, 6)] {
                gl.bind_buffer(glow::ARRAY_BUFFER, Some(self.formations[from]));
                for i in 0..3 {
                    gl.vertex_attrib_pointer_f32(
                        first + i,
                        3,
                        glow::FLOAT,
                        false,
                        (FLOATS * 4) as i32,
                        (i * 12) as i32,
                    );
                }
            }
        }
    }

    unsafe fn draw(&mut self, gl: &glow::Context, shot: &Shot, info: &egui::PaintCallbackInfo) {
        let view = info.viewport_in_pixels();
        let screen = [view.width_px as f32, view.height_px as f32];
        let origin = [view.left_px as f32, view.from_bottom_px as f32];
        let density = info.pixels_per_point;
        let narrow = if shot.narrow { 1.0 } else { 0.0 };
        unsafe {
            let uniform =
                |program: glow::Program, name: &str| gl.get_uniform_location(program, name);
            gl.clear_color(shot.stock[0], shot.stock[1], shot.stock[2], 1.0);
            gl.depth_mask(true);
            gl.clear(glow::COLOR_BUFFER_BIT | glow::DEPTH_BUFFER_BIT);
            gl.disable(glow::BLEND);

            gl.use_program(Some(self.sheet));
            gl.bind_vertex_array(Some(self.empty));
            gl.disable(glow::DEPTH_TEST);
            let p = self.sheet;
            gl.uniform_2_f32(uniform(p, "screen").as_ref(), screen[0], screen[1]);
            gl.uniform_2_f32(uniform(p, "origin").as_ref(), origin[0], origin[1]);
            gl.uniform_1_f32(uniform(p, "density").as_ref(), density);
            gl.uniform_3_f32_slice(uniform(p, "stock").as_ref(), &shot.stock);
            gl.uniform_3_f32_slice(uniform(p, "ink").as_ref(), &INK);
            gl.uniform_1_f32(uniform(p, "pattern").as_ref(), shot.pattern);
            gl.uniform_1_f32(uniform(p, "drawn").as_ref(), shot.drawn);
            gl.uniform_1_f32(uniform(p, "zoom").as_ref(), shot.zoom);
            gl.uniform_1_f32(uniform(p, "tilt").as_ref(), shot.tilt);
            gl.uniform_1_f32(uniform(p, "narrow").as_ref(), narrow);
            gl.draw_arrays(glow::TRIANGLES, 0, 3);

            gl.enable(glow::DEPTH_TEST);
            gl.depth_func(glow::LESS);
            gl.enable(glow::CULL_FACE);
            gl.use_program(Some(self.blocks));
            gl.bind_vertex_array(Some(self.scene));
            self.bind(gl, shot.stop);
            let p = self.blocks;
            gl.uniform_matrix_4_f32_slice(uniform(p, "camera").as_ref(), false, &shot.camera);
            gl.uniform_3_f32_slice(uniform(p, "eye").as_ref(), &shot.eye);
            gl.uniform_1_f32(
                uniform(p, "change").as_ref(),
                clamp01((shot.part - 0.06) / 0.88),
            );
            gl.uniform_1_f32(
                uniform(p, "intro").as_ref(),
                clamp01((shot.intro - 0.3) / 0.7),
            );
            gl.uniform_3_f32_slice(uniform(p, "stock").as_ref(), &shot.stock);
            gl.uniform_3_f32_slice(uniform(p, "ink").as_ref(), &INK);
            gl.uniform_1_f32(uniform(p, "density").as_ref(), density);
            gl.uniform_2_f32(uniform(p, "screen").as_ref(), screen[0], screen[1]);
            gl.uniform_2_f32(uniform(p, "origin").as_ref(), origin[0], origin[1]);
            gl.uniform_1_f32(uniform(p, "narrow").as_ref(), narrow);
            gl.uniform_1_f32(uniform(p, "reach").as_ref(), shot.reach);
            gl.draw_arrays_instanced(glow::TRIANGLES, 0, 36, COUNT as i32);

            // Leave things as egui expects them.
            gl.disable(glow::DEPTH_TEST);
            gl.disable(glow::CULL_FACE);
            gl.bind_vertex_array(None);
            gl.use_program(None);
        }
    }
}

fn paint(gl: &glow::Context, shot: &Shot, info: &egui::PaintCallbackInfo) {
    let Ok(mut state) = STATE.lock() else { return };
    if let State::Untried = *state {
        *state = match unsafe { Gl::new(gl) } {
            Ok(ready) => State::Ready(ready),
            Err(error) => {
                eprintln!("The 3D intro could not start: {error}");
                FAILED.store(true, Ordering::Relaxed);
                State::Failed
            }
        };
    }
    if let State::Ready(ready) = &mut *state {
        unsafe { ready.draw(gl, shot, info) };
    }
}

// ---------------------------------------------------------------------------------------------------------
// The trip: scrolling, the words at each stop, the route and the labels. Same story as LandingJourney.tsx.

struct Stop {
    name: &'static str,
    title: &'static str,
    body: &'static str,
    detail: Option<&'static str>,
    link: Option<(&'static str, Outcome)>,
    dark: bool,
}

const STOPS: [Stop; 7] = [
    Stop {
        name: "Ask",
        title: "What is money?",
        body: "Paper, ink and a promise. It works because we trust each other to accept it.",
        detail: Some("KellyOS is where you practise with virtual money."),
        link: None,
        dark: false,
    },
    Stop {
        name: "Wake up",
        title: "It never grows on trees.",
        body: "Not mine. Not yours, at least.",
        detail: Some("So try here."),
        link: None,
        dark: false,
    },
    Stop {
        name: "Place it",
        title: "A price is an agreement.",
        body: "Someone buys. Someone sells. Choose a market or limit order, check the estimated charges, then see how it fills.",
        detail: Some("Every order uses virtual money."),
        link: Some(("Open Orders", Outcome::Trade)),
        dark: false,
    },
    Stop {
        name: "Read it",
        title: "Tomorrow is never a straight line.",
        body: "Volatility shows how widely prices move. On the Desk, compare it with charts and correlations.",
        detail: Some("Type VOL AAPL to open its volatility."),
        link: Some(("Open Desk", Outcome::Desk)),
        dark: true,
    },
    Stop {
        name: "Test it",
        title: "Hope is not proof.",
        body: "This idea made money, but buy and hold made more. Write a rule in JavaScript, or import signals from Python.",
        detail: Some("Review fills, return and drawdown."),
        link: Some(("Open Python Lab", Outcome::Tool("PYTHON"))),
        dark: false,
    },
    Stop {
        name: "Size it",
        title: "Being right is not enough.",
        body: "Win 60% of the time, and betting half your money each time still loses over the long run. Practise sizing in Quant Gym.",
        detail: Some("Also train market making, probability and calibration."),
        link: Some(("Open Quant Gym", Outcome::Tool("GYM"))),
        dark: false,
    },
    Stop {
        name: "Begin",
        title: "Make your mistakes on paper.",
        body: "Your demo account starts with ₹10,00,000 and $10,000 in virtual cash.",
        detail: Some("No real money. Just practice."),
        link: None,
        dark: true,
    },
];

// Rupee notes show their value in many languages. This stop asks our question the same way.
const LANGUAGES: [(&str, &str); 8] = [
    ("hi", "पैसा क्या है?"),
    ("bn", "টাকা কী?"),
    ("ta", "பணம் என்றால் என்ன?"),
    ("te", "డబ్బు అంటే ఏమిటి?"),
    ("mr", "पैसा म्हणजे काय?"),
    ("gu", "પૈસા શું છે?"),
    ("kn", "ಹಣ ಎಂದರೇನು?"),
    ("pa", "ਪੈਸਾ ਕੀ ਹੈ?"),
];

// Distances are in screen heights. Each stop holds still, then the camera travels to the next.
const HOLD: f32 = 0.35;
const MOVE: f32 = 1.15;
const STEP: f32 = HOLD + MOVE;
const SCREENS: f32 = LAST_STOP as f32 * STEP + HOLD;
fn rest_at(stop: usize) -> f32 {
    if stop == 0 {
        0.0
    } else {
        stop as f32 * STEP + HOLD / 2.0
    }
}
fn time_at(screens: f32) -> f32 {
    let stop = (screens / STEP).floor().max(0.0);
    (stop + clamp01((screens - stop * STEP - HOLD) / MOVE)).min(LAST_STOP as f32)
}
fn ease_out(v: f32) -> f32 {
    1.0 - (1.0 - v).powi(3)
}

const NIGHT: Color32 = Color32::from_rgb(0x34, 0x3a, 0x33);
const PANEL: Color32 = Color32::from_rgb(0x4b, 0x52, 0x49);
const MIST: Color32 = Color32::from_rgb(0xe6, 0xe7, 0xda);
const LIGHT: Color32 = Color32::from_rgb(0xfd, 0xfd, 0xf6);
const SKY: Color32 = Color32::from_rgb(0x6f, 0xcd, 0xf8);
const RULE: Color32 = Color32::from_rgb(0x86, 0x8d, 0x7e);
const SIGNAL: Color32 = Color32::from_rgb(0xdf, 0xe6, 0x50);
const SIGNAL_HOVER: Color32 = Color32::from_rgb(0xed, 0xf2, 0x8c);

/// What the visitor chose.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Outcome {
    Showing,
    /// Skip to the app as it is.
    Desk,
    /// Open the Account page to log in.
    LogIn,
    /// Open the Account page to create a demo account.
    SignUp,
    /// Open the Account page's order ticket.
    Trade,
    /// Open a workspace tool in the browser.
    Tool(&'static str),
}

/// A critically damped spring, like Motion's useSpring.
#[derive(Default)]
struct Spring {
    value: f32,
    speed: f32,
}
impl Spring {
    fn step(&mut self, target: f32, dt: f32, stiffness: f32, damping: f32, mass: f32) -> bool {
        let mut left = dt.min(0.1);
        while left > 0.0 {
            let h = left.min(1.0 / 240.0);
            let force = -stiffness * (self.value - target) - damping * self.speed;
            self.speed += force / mass * h;
            self.value += self.speed * h;
            left -= h;
        }
        let moving = (self.value - target).abs() > 1e-4 || self.speed.abs() > 1e-3;
        if !moving {
            self.value = target;
            self.speed = 0.0;
        }
        moving
    }
}

pub struct Journey {
    /// Where the visitor has scrolled to, in screen heights.
    target: f32,
    glide: Spring,
    /// A glide to a stop: (from, to, start, seconds).
    tween: Option<(f32, f32, f64, f64)>,
    started: Option<f64>,
    pointer: [Spring; 2],
    /// Where a press or touch began, and the stop showing then. A swipe moves one stop.
    press: Option<(Pos2, usize)>,
}

impl Default for Journey {
    fn default() -> Self {
        Self::new()
    }
}

impl Journey {
    pub fn new() -> Self {
        Self {
            target: 0.0,
            glide: Spring::default(),
            tween: None,
            started: None,
            pointer: Default::default(),
            press: None,
        }
        .with_test_place()
    }

    /// Test builds only: MONIFY_TEST_TIME=2.5 starts halfway between the third and fourth stops.
    #[cfg_attr(not(feature = "test-hooks"), allow(unused_mut))]
    fn with_test_place(mut self) -> Self {
        #[cfg(feature = "test-hooks")]
        if let Some(time) = std::env::var("MONIFY_TEST_TIME")
            .ok()
            .and_then(|t| t.parse::<f32>().ok())
        {
            let stop = time.floor().clamp(0.0, LAST_STOP as f32);
            let screens = if time.fract() == 0.0 {
                rest_at(stop as usize)
            } else {
                stop * STEP + HOLD + time.fract() * MOVE
            };
            self.target = screens;
            self.glide.value = screens;
        }
        self
    }

    fn time(&self) -> f32 {
        time_at(self.glide.value.clamp(0.0, SCREENS))
    }

    fn go(&mut self, stop: usize, now: f64) {
        let to = rest_at(stop.min(LAST_STOP));
        let active = self.time().round() as usize;
        let seconds = (1.0 + (stop as f64 - active as f64).abs() * 0.35).min(2.4);
        self.tween = Some((self.target, to, now, seconds));
    }

    /// Draws the trip over the whole window. Returns what the visitor chose, or `Showing`.
    pub fn show(&mut self, ctx: &Context) -> Outcome {
        let now = ctx.input(|input| input.time);
        let dt = ctx.input(|input| input.stable_dt).min(0.1);
        let started = *self.started.get_or_insert(now);
        let screen = ctx.content_rect();
        let mut outcome = Outcome::Showing;

        // Scrolling, dragging and keys move along the trip.
        let (wheel, keys, presses) = ctx.input(|input| {
            let presses: Vec<(Pos2, bool)> = input
                .events
                .iter()
                .filter_map(|event| match event {
                    egui::Event::PointerButton {
                        pos,
                        button: egui::PointerButton::Primary,
                        pressed,
                        ..
                    } => Some((*pos, *pressed)),
                    _ => None,
                })
                .collect();
            let keys: Vec<Key> = input
                .events
                .iter()
                .filter_map(|event| match event {
                    egui::Event::Key {
                        key, pressed: true, ..
                    } => Some(*key),
                    _ => None,
                })
                .collect();
            (input.smooth_scroll_delta.y, keys, presses)
        });
        let active = self.time().round() as usize;
        // A swipe goes to the next or the last stop, even a quick one that starts and ends in one frame.
        for (at, pressed) in presses {
            if pressed {
                self.press = Some((at, active));
            } else if let Some((from, stop)) = self.press.take() {
                let moved = at.y - from.y;
                if moved.abs() > (screen.height() * 0.04).max(24.0) {
                    let next = if moved < 0.0 {
                        stop + 1
                    } else {
                        stop.saturating_sub(1)
                    };
                    self.go(next, now);
                }
            }
        }
        for key in keys {
            match key {
                Key::ArrowDown | Key::PageDown | Key::Space | Key::ArrowRight => {
                    self.go(active + 1, now)
                }
                Key::ArrowUp | Key::PageUp | Key::ArrowLeft => {
                    self.go(active.saturating_sub(1), now)
                }
                Key::Home => self.go(0, now),
                Key::End => self.go(LAST_STOP, now),
                Key::Escape => outcome = Outcome::Desk,
                _ => {}
            }
        }
        if wheel != 0.0 {
            self.tween = None;
            self.target = (self.target - wheel / screen.height()).clamp(0.0, SCREENS);
        }
        if let Some((from, to, start, seconds)) = self.tween {
            let t = (((now - start) / seconds) as f32).clamp(0.0, 1.0);
            let eased = if t < 0.5 {
                4.0 * t * t * t
            } else {
                1.0 - (-2.0 * t + 2.0).powi(3) / 2.0
            };
            self.target = mix(from, to, eased);
            if t >= 1.0 {
                self.tween = None;
            }
        }
        let mut moving = self.tween.is_some();
        moving |= self.glide.step(self.target, dt, 210.0, 36.0, 0.6);
        let pointer = ctx
            .input(|input| input.pointer.hover_pos())
            .filter(|_| !cfg!(target_os = "android"));
        let aim_at = pointer.map_or([0.0, 0.0], |p| {
            [
                ((p.x - screen.left()) / screen.width()) * 2.0 - 1.0,
                ((p.y - screen.top()) / screen.height()) * 2.0 - 1.0,
            ]
        });
        for (spring, goal) in self.pointer.iter_mut().zip(aim_at) {
            moving |= spring.step(goal, dt, 60.0, 18.0, 1.0);
        }
        // The opening: the paper pulls back and the blocks rise, over 2.6 seconds.
        let t = (((now - started) / 2.6) as f32).clamp(0.0, 1.0);
        let intro = if self.glide.value > 0.05 && t == 0.0 {
            1.0
        } else {
            1.0 - (1.0 - t).powi(4)
        };
        if moving || intro < 1.0 {
            ctx.request_repaint();
        }

        let time = self.time();
        let active = time.round() as usize;
        let size = screen.size();
        let shot = shot(
            time,
            intro,
            [self.pointer[0].value, self.pointer[1].value],
            size.x,
            size.y,
        );

        Area::new(Id::unique("journey"))
            .order(Order::Foreground)
            .fixed_pos(screen.min)
            .interactable(true)
            .show(ctx, |ui| {
                let back = ui.allocate_rect(screen, Sense::click_and_drag());
                // Follow the finger while it is down; the release above glides on to a stop.
                if back.dragged() && self.press.is_some() {
                    self.tween = None;
                    self.target =
                        (self.target - back.drag_delta().y / screen.height()).clamp(0.0, SCREENS);
                    ctx.request_repaint();
                }
                let world = shot;
                let callback = egui_glow::CallbackFn::new(move |info, painter| {
                    paint(painter.gl(), &world, &info);
                });
                ui.painter().add(egui::PaintCallback {
                    rect: screen,
                    callback: Arc::new(callback),
                });

                let painter = ui.painter_at(screen);
                // The visitor's dot.
                if let Some((at, _)) = place(&shot.camera, shot.you, size) {
                    let distance = minus(shot.you, shot.eye);
                    let distance = dot(distance, distance).sqrt();
                    let radius = (900.0 / distance).clamp(24.0, 46.0) / 2.0;
                    let visible = clamp01(intro * 3.0 - 2.0);
                    let at = screen.min + at.to_vec2();
                    painter.circle_filled(
                        at,
                        radius,
                        fade(Color32::from_rgb(0x2b, 0x17, 0x10), visible),
                    );
                    painter.circle_filled(at, radius * 0.6, fade(LIGHT, visible));
                }
                // Labels attached to points in the world.
                for (stop, text, value, at) in labels() {
                    let shown = clamp01(1.0 - (time - stop as f32).abs() / 0.1);
                    if shown <= 0.0 {
                        continue;
                    }
                    let at = [at[0], at[1], at[2] + stop_z(stop)];
                    if let Some((spot, _)) = place(&shot.camera, at, size) {
                        tag(
                            &painter,
                            screen.min + spot.to_vec2(),
                            text,
                            value.as_deref(),
                            shown,
                        );
                    }
                }
                for (i, stop) in STOPS.iter().enumerate() {
                    if let Some(choice) = self.words(ui, screen, i, stop, time, active == i, now) {
                        outcome = choice;
                    }
                }
                if let Some(choice) = self.chrome(ui, screen, &shot, time, active, now) {
                    outcome = choice;
                }
            });
        outcome
    }

    /// Words leave before the camera moves fast, then return once it slows down.
    #[allow(clippy::too_many_arguments)]
    fn words(
        &mut self,
        ui: &mut Ui,
        screen: Rect,
        i: usize,
        stop: &Stop,
        time: f32,
        active: bool,
        now: f64,
    ) -> Option<Outcome> {
        let arrive = if i == 0 {
            1.0
        } else {
            clamp01((time - i as f32 + 0.3) / 0.3)
        };
        let leave = if i == LAST_STOP {
            0.0
        } else {
            clamp01((time - i as f32) / 0.26)
        };
        let opacity = arrive * (1.0 - leave);
        if opacity <= 0.01 {
            return None;
        }
        let shift = (1.0 - ease_out(arrive)) * 72.0 - leave * 56.0;
        let wide = screen.width() >= 1024.0;
        let short = screen.height() < 704.0;
        let ink = if stop.dark { LIGHT } else { NIGHT };
        let rem = 16.0;
        let first = i == 0;
        let column = if wide {
            (screen.width() - 5.0 * rem).min(82.0 * rem)
        } else {
            (screen.width() - 2.5 * rem).min(40.0 * rem)
        };
        let left = screen.center().x - column / 2.0;
        let max = if first { 39.0 * rem } else { 31.0 * rem }.min(column);
        let title_size = if first {
            if wide {
                if short {
                    (screen.height() * 0.1).clamp(2.9 * rem, 4.4 * rem)
                } else {
                    (screen.width() * 0.08).clamp(3.6 * rem, 7.4 * rem)
                }
            } else {
                (screen.width() * 0.16)
                    .clamp(3.0 * rem, 6.0 * rem)
                    .min(if screen.width() < 420.0 {
                        2.75 * rem
                    } else {
                        f32::MAX
                    })
            }
        } else if wide {
            if short {
                (screen.height() * 0.08).clamp(2.1 * rem, 3.2 * rem)
            } else {
                (screen.width() * 0.043).clamp(2.2 * rem, 4.1 * rem)
            }
        } else {
            (screen.width() * 0.084).clamp(2.0 * rem, 3.4 * rem)
        };
        let body_size = if wide {
            (screen.width() * 0.0135).clamp(1.05 * rem, 1.25 * rem)
        } else {
            1.0 * rem
        };
        let line = if first { 0.88 } else { 1.0 };

        let painter = ui.painter().clone();
        let a = opacity;
        let text = |text: &str, font: FontId, color: Color32, width: f32, height: Option<f32>| {
            let mut job = LayoutJob::simple(text.to_owned(), font, fade(color, a), width);
            if let Some(height) = height {
                for section in &mut job.sections {
                    section.format.line_height = Some(height);
                }
            }
            painter.layout_job(job)
        };
        // Lay out first, then centre the block (or sit it at the bottom on narrow screens).
        let title = text(
            stop.title,
            theme::display(title_size),
            ink,
            max,
            Some(title_size * line),
        );
        let body = text(
            stop.body,
            FontId::proportional(body_size),
            ink,
            max.min(29.0 * rem),
            Some(body_size * if wide { 1.6 } else { 1.5 }),
        );
        let detail = stop.detail.filter(|_| !short).map(|d| {
            text(
                d,
                theme::bold(body_size),
                ink,
                max.min(29.0 * rem),
                Some(body_size * 1.6),
            )
        });
        let micro = first.then(|| {
            let words = "PAPER · INK · A PROMISE · ".repeat(14);
            text(&words, theme::bold(0.34 * rem), ink, f32::INFINITY, None)
        });
        let languages: Vec<_> = if first && !short {
            LANGUAGES
                .iter()
                .filter(|(lang, _)| theme::has_script(lang))
                .take(if wide { 8 } else { 2 })
                .map(|(_, q)| {
                    text(
                        q,
                        theme::bold(if wide { 0.98 * rem } else { 0.82 * rem }),
                        ink,
                        f32::INFINITY,
                        None,
                    )
                })
                .collect()
        } else {
            Vec::new()
        };
        let buttons = first || stop.link.is_some() || i == LAST_STOP;
        let mut height = title.size().y + 1.25 * rem + body.size().y;
        if let Some(micro) = &micro {
            height += 1.1 * rem + micro.size().y;
        }
        if let Some(detail) = &detail {
            height += 0.7 * rem + detail.size().y;
        }
        if buttons {
            height += 1.65 * rem + 3.0 * rem;
        }
        let rows = languages.len().div_ceil(2);
        let language_height =
            rows as f32 * 0.98 * rem * 1.5 + rows.saturating_sub(1) as f32 * 0.3 * rem;
        if rows > 0 {
            height += 2.0 * rem + language_height;
        }
        let top = if wide {
            let area = Rect::from_min_max(
                pos2(left, screen.top() + 5.0 * rem),
                pos2(left + column, screen.bottom() - 2.5 * rem),
            );
            area.center().y - height / 2.0
        } else {
            screen.bottom() - 3.4 * rem - height
        } + shift;

        let mut y = top;
        painter.galley(pos2(left, y), title.clone(), ink);
        y += title.size().y;
        if let Some(micro) = micro {
            y += 1.1 * rem;
            // From a distance it looks like a line under the title. Up close, it is made of tiny words.
            let clip = Rect::from_min_size(pos2(left, y), vec2(title.size().x, micro.size().y));
            ui.painter()
                .with_clip_rect(clip)
                .galley(pos2(left, y), micro.clone(), ink);
            y += micro.size().y;
        }
        y += 1.25 * rem;
        painter.galley(pos2(left, y), body.clone(), ink);
        y += body.size().y;
        if let Some(detail) = detail {
            y += 0.7 * rem;
            painter.galley(pos2(left, y), detail.clone(), ink);
            y += detail.size().y;
        }
        let mut choice = None;
        if buttons {
            y += 1.65 * rem;
            let mut x = left;
            let interact = active && opacity > 0.6;
            let (label, wanted, primary) = match (first, stop.link) {
                (_, Some((label, wanted))) => (label, wanted, false),
                _ => ("Open a demo account", Outcome::SignUp, true),
            };
            let (fill, hover, color) = match (primary || stop.link.is_some(), stop.dark) {
                (_, true) => (SIGNAL, SIGNAL_HOVER, NIGHT),
                _ => (NIGHT, PANEL, LIGHT),
            };
            let rect = button(
                ui,
                ui.scope_id().with(("journey-go", i)),
                pos2(x, y),
                label,
                fill,
                hover,
                color,
                a,
                interact,
            );
            if rect.1 {
                choice = Some(wanted);
            }
            x = rect.0.right() + 1.1 * rem;
            if first {
                // "Find out" flies to the next stop.
                let galley = text(
                    "Find out  ↓",
                    theme::bold(0.875 * rem),
                    ink,
                    f32::INFINITY,
                    None,
                );
                let area =
                    Rect::from_min_size(pos2(x, y), vec2(galley.size().x + 0.5 * rem, 3.0 * rem));
                let response = ui.interact(
                    area,
                    ui.scope_id().with("journey-find-out"),
                    if interact {
                        Sense::click()
                    } else {
                        Sense::hover()
                    },
                );
                let at = pos2(
                    area.left() + 0.25 * rem,
                    area.center().y - galley.size().y / 2.0,
                );
                if response.hovered() {
                    ui.painter().hline(
                        at.x..=at.x + galley.size().x,
                        at.y + galley.size().y,
                        Stroke::new(1.0, fade(ink, a)),
                    );
                }
                ui.painter().galley(at, galley, ink);
                if response.clicked() {
                    self.go(1, now);
                }
            }
            y += 3.0 * rem;
        }
        if rows > 0 {
            y += 2.0 * rem;
            ui.painter().vline(
                left,
                y..=y + language_height,
                Stroke::new(2.0, fade(ink, a)),
            );
            let width = languages
                .iter()
                .step_by(2)
                .map(|g| g.size().x)
                .fold(0.0, f32::max);
            for (n, galley) in languages.into_iter().enumerate() {
                let x = left + 1.0 * rem + if n % 2 == 1 { width + 1.75 * rem } else { 0.0 };
                let row = (n / 2) as f32;
                ui.painter().galley(
                    pos2(x, y + row * (0.98 * rem * 1.5 + 0.3 * rem)),
                    galley,
                    ink,
                );
            }
        }
        choice
    }

    /// The top bar, the route between stops, the progress line and the "made up" note.
    fn chrome(
        &mut self,
        ui: &mut Ui,
        screen: Rect,
        shot: &Shot,
        time: f32,
        active: usize,
        now: f64,
    ) -> Option<Outcome> {
        let rem = 16.0;
        let wide = screen.width() >= 1024.0;
        let edge = if wide {
            (screen.width() / 2.0 - 41.0 * rem).max(2.5 * rem)
        } else {
            1.25 * rem
        };
        let mut choice = None;
        let travel = time / LAST_STOP as f32;
        // The bar floats on paper, like the web page's, so its words are always dark.
        let ink = NIGHT;

        // Top bar: the brand, Log in and Sign up, like the web page's floating bar.
        let bar = Rect::from_min_size(
            screen.min + vec2(0.75 * rem, 0.75 * rem),
            vec2(screen.width() - 1.5 * rem, 3.6 * rem),
        );
        let painter = ui.painter();
        let wide_bar = if wide {
            bar.width().min(82.0 * rem)
        } else {
            bar.width()
        };
        let bar = Rect::from_center_size(bar.center(), vec2(wide_bar, bar.height()));
        painter.rect(
            bar,
            14.0,
            Color32::from_rgba_unmultiplied(0xf3, 0xf4, 0xe8, 235),
            Stroke::new(1.0, fade(RULE, 0.45)),
            StrokeKind::Inside,
        );
        let mark = Rect::from_min_size(
            pos2(bar.left() + 0.6 * rem, bar.center().y - 1.0 * rem),
            vec2(2.0 * rem, 2.0 * rem),
        );
        painter.rect_filled(mark, 6.0, NIGHT);
        let candle = |x: f32, top: f32, bottom: f32, color: Color32| {
            let s = mark.width() / 64.0;
            painter.line_segment(
                [
                    pos2(mark.left() + x * s, mark.top() + top * s),
                    pos2(mark.left() + x * s, mark.top() + bottom * s),
                ],
                Stroke::new(2.4 * s, LIGHT),
            );
            painter.rect_filled(
                Rect::from_min_max(
                    pos2(mark.left() + (x - 4.0) * s, mark.top() + (top + 6.0) * s),
                    pos2(mark.left() + (x + 4.0) * s, mark.top() + (bottom - 6.0) * s),
                ),
                1.0,
                color,
            );
        };
        candle(18.0, 17.0, 50.0, SIGNAL);
        candle(46.0, 13.0, 47.0, LIGHT);
        let s = mark.width() / 64.0;
        painter.line_segment(
            [
                pos2(mark.left() + 18.0 * s, mark.top() + 24.0 * s),
                pos2(mark.left() + 31.0 * s, mark.top() + 37.0 * s),
            ],
            Stroke::new(4.0 * s, LIGHT),
        );
        painter.line_segment(
            [
                pos2(mark.left() + 31.0 * s, mark.top() + 37.0 * s),
                pos2(mark.left() + 46.0 * s, mark.top() + 21.0 * s),
            ],
            Stroke::new(4.0 * s, LIGHT),
        );
        painter.text(
            pos2(mark.right() + 0.6 * rem, bar.center().y),
            Align2::LEFT_CENTER,
            "KellyOS",
            theme::bold(1.2 * rem),
            ink,
        );

        let mut x = bar.right() - 0.6 * rem;
        for (label, wanted, primary) in [
            ("Sign up free", Outcome::SignUp, true),
            ("Log in", Outcome::LogIn, false),
            ("Skip to the Desk", Outcome::Desk, false),
        ] {
            let font = theme::bold(0.9 * rem);
            let galley =
                ui.painter()
                    .layout_no_wrap(label.into(), font, if primary { NIGHT } else { ink });
            let width = galley.size().x + 1.8 * rem;
            let rect = Rect::from_min_size(
                pos2(x - width, bar.center().y - 1.3 * rem),
                vec2(width, 2.6 * rem),
            );
            let response = ui.interact(
                rect,
                ui.scope_id().with(("journey-top", label)),
                Sense::click(),
            );
            if primary {
                ui.painter().rect_filled(
                    rect,
                    10.0,
                    if response.hovered() {
                        SIGNAL_HOVER
                    } else {
                        SIGNAL
                    },
                );
            } else if response.hovered() {
                ui.painter().rect_filled(rect, 10.0, fade(ink, 0.08));
            }
            ui.painter()
                .galley(rect.center() - galley.size() / 2.0, galley, ink);
            if response.clicked() {
                choice = Some(wanted);
            }
            x = rect.left() - 0.4 * rem;
            if !wide && !primary {
                break;
            }
        }

        // "This market and its numbers are made up."
        let note = ui.painter().layout_no_wrap(
            "This market and its numbers are made up.".into(),
            FontId::proportional(0.75 * rem),
            LIGHT,
        );
        let note_rect = Rect::from_min_size(
            pos2(
                screen.left() + edge,
                screen.bottom() - 1.1 * rem - note.size().y - 0.4 * rem,
            ),
            note.size() + vec2(1.0 * rem, 0.4 * rem),
        );
        if wide {
            ui.painter().rect_filled(note_rect, 6.4, NIGHT);
            ui.painter()
                .galley(note_rect.min + vec2(0.5 * rem, 0.2 * rem), note, LIGHT);
        }

        if wide {
            // The route: seven stops, each a button, with a dot that travels along the line.
            let cell = 4.7 * rem;
            let inner = vec2(cell * 7.0, 2.9 * rem);
            let route = Rect::from_min_size(
                pos2(
                    screen.right() - edge - inner.x - 0.8 * rem,
                    screen.bottom() - 1.25 * rem - inner.y - 0.3 * rem,
                ),
                inner + vec2(0.8 * rem, 0.3 * rem),
            );
            ui.painter().rect(
                route,
                14.4,
                NIGHT,
                Stroke::new(1.0, RULE),
                StrokeKind::Inside,
            );
            let start = route.left() + 0.4 * rem;
            for (i, stop) in STOPS.iter().enumerate() {
                let rect = Rect::from_min_size(
                    pos2(start + i as f32 * cell, route.top() + 0.3 * rem),
                    vec2(cell, 2.9 * rem),
                );
                let response = ui.interact(
                    rect,
                    ui.scope_id().with(("journey-route", i)),
                    Sense::click(),
                );
                let current = i == active;
                let font = if current {
                    theme::bold(0.8 * rem)
                } else {
                    FontId::proportional(0.8 * rem)
                };
                let color = if current || response.hovered() {
                    LIGHT
                } else {
                    MIST
                };
                ui.painter().text(
                    pos2(rect.center().x, rect.top() + 0.75 * rem + 0.9 * rem),
                    Align2::CENTER_CENTER,
                    stop.name,
                    font,
                    color,
                );
                if response.clicked() {
                    self.go(i, now);
                }
            }
            let track_y = route.top() + 0.85 * rem;
            let (from, to) = (
                route.left() + 0.4 * rem + cell / 2.0,
                route.left() + 0.4 * rem + cell * 6.5,
            );
            ui.painter()
                .hline(from..=to, track_y, Stroke::new(1.0, SKY));
            let at = pos2(mix(from, to, travel), track_y);
            ui.painter()
                .circle(at, 7.5, SIGNAL, Stroke::new(3.0, NIGHT));
        } else {
            // On phones, a thin progress line along the bottom.
            let line = Rect::from_min_size(
                pos2(screen.left(), screen.bottom() - 3.0),
                vec2(screen.width(), 3.0),
            );
            ui.painter().rect_filled(line, 0.0, RULE);
            ui.painter().rect_filled(
                Rect::from_min_size(line.min, vec2(line.width() * travel, 3.0)),
                0.0,
                SIGNAL,
            );
        }
        let _ = shot;
        choice
    }
}

fn fade(color: Color32, amount: f32) -> Color32 {
    color.gamma_multiply(amount.clamp(0.0, 1.0))
}

/// A label on a stem, pointing at a place in the world.
fn tag(painter: &egui::Painter, at: Pos2, text: &str, value: Option<&str>, shown: f32) {
    let rem = 16.0;
    let mut job = LayoutJob::default();
    job.append(
        text,
        0.0,
        egui::TextFormat::simple(theme::bold(0.8 * rem), fade(LIGHT, shown)),
    );
    if let Some(value) = value {
        job.append(
            value,
            0.5 * rem,
            egui::TextFormat::simple(theme::bold(0.8 * rem), fade(LIGHT, shown)),
        );
    }
    let galley = painter.layout_job(job);
    let size = galley.size() + vec2(1.3 * rem, 0.7 * rem);
    let stem = 1.4 * rem;
    let rect = Rect::from_min_size(pos2(at.x - size.x / 2.0, at.y - stem - size.y), size);
    painter.rect(
        rect,
        8.0,
        fade(NIGHT, shown),
        Stroke::new(1.0, fade(RULE, shown)),
        StrokeKind::Inside,
    );
    painter.line_segment(
        [pos2(at.x, rect.bottom()), pos2(at.x, rect.bottom() + stem)],
        Stroke::new(2.0, fade(NIGHT, shown)),
    );
    painter.galley(rect.min + vec2(0.65 * rem, 0.35 * rem), galley, LIGHT);
}

/// A rounded button with an arrow. Returns its rectangle and whether it was clicked.
#[allow(clippy::too_many_arguments)]
fn button(
    ui: &mut Ui,
    id: Id,
    at: Pos2,
    label: &str,
    fill: Color32,
    hover: Color32,
    color: Color32,
    alpha: f32,
    interact: bool,
) -> (Rect, bool) {
    let rem = 16.0;
    let galley =
        ui.painter()
            .layout_no_wrap(label.into(), theme::bold(0.875 * rem), fade(color, alpha));
    let rect = Rect::from_min_size(at, vec2(galley.size().x + 1.9 * rem + 1.6 * rem, 3.0 * rem));
    let response = ui.interact(
        rect,
        id,
        if interact {
            Sense::click()
        } else {
            Sense::hover()
        },
    );
    let hovered = interact && response.hovered();
    ui.painter().rect_filled(
        rect,
        CornerRadius::same(10),
        fade(if hovered { hover } else { fill }, alpha),
    );
    let text_at = pos2(
        rect.left() + 0.95 * rem,
        rect.center().y - galley.size().y / 2.0,
    );
    let arrow_x = text_at.x + galley.size().x + 0.65 * rem + if hovered { 2.0 } else { 0.0 };
    ui.painter().galley(text_at, galley, color);
    // An arrow pointing up and to the right.
    let c = pos2(
        arrow_x + 0.5 * rem,
        rect.center().y - if hovered { 2.0 } else { 0.0 },
    );
    let r = 0.3 * rem;
    let stroke = Stroke::new(1.8, fade(color, alpha));
    ui.painter()
        .line_segment([pos2(c.x - r, c.y + r), pos2(c.x + r, c.y - r)], stroke);
    ui.painter().line_segment(
        [pos2(c.x - r * 0.4, c.y - r), pos2(c.x + r, c.y - r)],
        stroke,
    );
    ui.painter().line_segment(
        [pos2(c.x + r, c.y - r), pos2(c.x + r, c.y + r * 0.4)],
        stroke,
    );
    (rect, interact && response.clicked())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_stop_has_a_full_set_of_blocks() {
        for (stop, build) in FORMATIONS.iter().enumerate() {
            assert!(build(stop_z(stop)).len() >= COUNT, "stop {stop}");
        }
    }

    #[test]
    fn random_numbers_match_the_web() {
        // mulberry32(20) in JavaScript gives 0.75261066, 0.38500334, 0.59760688.
        let mut next = random(20);
        for expected in [0.752_610_7, 0.385_003_3, 0.597_606_9] {
            assert!((next() - expected).abs() < 1e-6);
        }
    }

    #[test]
    fn scrolling_reaches_each_stop() {
        for stop in 0..=LAST_STOP {
            assert!(
                (time_at(rest_at(stop)) - stop as f32).abs() < 1e-5,
                "stop {stop}"
            );
        }
        assert_eq!(time_at(SCREENS), LAST_STOP as f32);
    }

    #[test]
    fn labels_use_the_numbers_in_the_world() {
        let all = labels();
        let idea = all.iter().find(|l| l.1 == "Your idea").unwrap();
        assert_eq!(idea.2.as_deref(), Some("+4.3%"));
        let fall = all.iter().find(|l| l.1 == "Worst fall").unwrap();
        assert_eq!(fall.2.as_deref(), Some("−13.9%"));
    }
}
