//! KellyOS for Windows. Every screen is drawn in Rust, with no web view.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![forbid(unsafe_code)]

use eframe::egui::ViewportBuilder;
use eframe::icon_data::from_png_bytes;

fn main() -> eframe::Result {
    let icon = from_png_bytes(include_bytes!("../icon.png")).unwrap_or_default();
    #[cfg_attr(not(feature = "test-hooks"), allow(unused_mut))]
    let mut viewport = ViewportBuilder::default()
        .with_title("KellyOS")
        .with_icon(icon)
        .with_inner_size([1440.0, 900.0])
        .with_min_inner_size([960.0, 640.0]);
    // Window tests open the app off-screen without taking focus, so they never get in the owner's way.
    #[cfg(feature = "test-hooks")]
    if std::env::var_os("MONIFY_TEST_OFFSCREEN").is_some() {
        viewport = viewport
            .with_position([-4000.0, -4000.0])
            .with_active(false);
    }
    let options = eframe::NativeOptions {
        viewport,
        persist_window: false,
        // The opening trip draws 3D blocks, which need a depth buffer. Multisampling smooths their edges.
        depth_buffer: 24,
        multisampling: 4,
        ..Default::default()
    };
    monify_desktop::run(options, monify_desktop::Hooks::default())
}
