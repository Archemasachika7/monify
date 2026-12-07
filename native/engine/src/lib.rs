//! KellyOS's calculations, shared by its native apps.
//!
//! This is a port of `src/lib/quant.ts`, the Desk commands, and the helpers they use. `tests/parity.rs` checks that both give the
//! same answers. There is no network or file access here, and no outside library.
//! Unlike the TypeScript version, functions return nothing when a price or return is not a usable number.
#![forbid(unsafe_code)]

pub mod commands;
pub mod correlation;
pub mod data;
#[cfg(feature = "forecast")]
pub mod forecast;
pub mod keep;
pub mod math;
pub mod options;
pub mod pairs;
pub mod regime;
pub mod risk;
pub mod scenarios;
pub mod sessions;
pub mod structure;
pub mod treemap;
pub mod volatility;
