//! KellyOS's native app. Every screen is drawn in Rust with egui, with no web view.
//! The same code runs on Windows (`main.rs`) and on Android (the `monify-android` crate).
// Unsafe code is refused everywhere except the opening trip's OpenGL calls (journey.rs), which need it.
#![deny(unsafe_code)]

mod account;
mod api;
mod app;
mod charts;
mod film3d;
mod journey;
mod launch;
mod mood;
mod news;
mod panels;
pub mod platform;
mod promises;
mod store;
mod theme;
mod ticker;
mod tools;
mod tour;
mod welcome;
mod widgets;
mod workspace;

/// What the platform can do that the shared app cannot do by itself.
#[derive(Default)]
pub struct Hooks {
    /// Shows (true) or hides (false) the on-screen keyboard. Android needs this; Windows does not.
    pub keyboard: Option<Box<dyn Fn(bool)>>,
    /// Space taken by the system bars, in physical pixels: [top, bottom]. Android needs this,
    /// because its status and navigation bars sit over the app.
    pub insets: Option<Box<dyn Fn() -> [f32; 2]>>,
    /// The phone's "Remove animations" setting. Windows reads its own setting in `platform::reduced_motion`.
    pub reduced_motion: bool,
}

/// Starts checking KellyOS and loading prices, then opens the app with these window options.
pub fn run(options: eframe::NativeOptions, hooks: Hooks) -> eframe::Result {
    // Tests can choose another port on this device. Stop if the address is wrong, instead of opening the real account.
    let setting = std::env::var("MONIFY_SERVER").ok();
    let Some(server) = api::server_address(setting.as_deref()) else {
        eprintln!("MONIFY_SERVER must look like http://127.0.0.1:8793");
        std::process::exit(2);
    };
    let workspace = workspace::Workspace::load();
    let visible = &workspace.panes[..workspace.layout];
    let symbols = visible.iter().flat_map(panels::needs).map(String::from);
    #[cfg_attr(not(feature = "test-hooks"), allow(unused_mut))]
    let mut store = store::Store::start(server, symbols.collect());
    // Tests can start one film directly: MONIFY_TEST_FILM=launch, login, signup, promises or tour.
    #[cfg(feature = "test-hooks")]
    if let Ok(film) = std::env::var("MONIFY_TEST_FILM")
        && (film == "login" || film == "signup")
    {
        store.welcome = Some(film == "signup");
    }
    eframe::run_native(
        "KellyOS",
        options,
        Box::new(move |cc| {
            Ok(Box::new(app::App::new(
                &cc.egui_ctx,
                store,
                workspace,
                hooks,
            )))
        }),
    )
}
