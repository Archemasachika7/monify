//! Monify for Windows. Every screen is drawn in Rust, with no web view.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![forbid(unsafe_code)]

mod account;
mod api;
mod app;
mod charts;
mod panels;
mod store;
mod theme;
mod tools;
mod widgets;
mod workspace;

use eframe::egui::ViewportBuilder;
use eframe::icon_data::from_png_bytes;

fn main() -> eframe::Result {
    // Tests can choose another port on this PC. Stop if the address is wrong, instead of opening the real account.
    let setting = std::env::var("MONIFY_SERVER").ok();
    let Some(server) = api::server_address(setting.as_deref()) else {
        eprintln!("MONIFY_SERVER must look like http://127.0.0.1:8793");
        std::process::exit(2);
    };
    let workspace = workspace::Workspace::load();
    let visible = &workspace.panes[..workspace.layout];
    let symbols = visible.iter().flat_map(panels::needs).map(String::from);
    let store = store::Store::start(server, symbols.collect());
    let icon = from_png_bytes(include_bytes!("../icon.png")).unwrap_or_default();
    let options = eframe::NativeOptions {
        viewport: ViewportBuilder::default()
            .with_title("Monify")
            .with_icon(icon)
            .with_inner_size([1440.0, 900.0])
            .with_min_inner_size([960.0, 640.0]),
        persist_window: false,
        ..Default::default()
    };
    eframe::run_native(
        "Monify",
        options,
        Box::new(move |cc| Ok(Box::new(app::App::new(&cc.egui_ctx, store, workspace)))),
    )
}
