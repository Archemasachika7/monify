//! What differs between Windows and Android: where settings live, where the login session is kept,
//! which fonts to load and whether workspace tools can open.
use std::path::PathBuf;
use std::sync::OnceLock;

/// The app's private folder on Android, given by the system when the app starts.
static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();

/// Android only: sets the app's private folder. Called once, before the app starts.
pub fn set_data_dir(path: PathBuf) {
    let _ = DATA_DIR.set(path);
}

/// The folder for KellyOS's settings: `%APPDATA%\KellyOS` on Windows, the app's private folder on Android.
pub fn data_dir() -> Option<PathBuf> {
    if let Some(path) = DATA_DIR.get() {
        return Some(path.clone());
    }
    Some(PathBuf::from(std::env::var_os("APPDATA")?).join("Monify"))
}

/// How a font file is used.
#[derive(Clone, Copy, PartialEq)]
pub enum FontUse {
    Regular,
    Bold,
    /// Only for characters the main fonts lack.
    Fallback,
    /// The large serif headings of the opening trip.
    Display,
    /// Letters for these languages, used only where the main fonts lack them.
    Script(&'static [&'static str]),
}

/// Languages the opening trip asks "What is money?" in.
pub const INDIAN: &[&str] = &["hi", "bn", "ta", "te", "mr", "gu", "kn", "pa"];

/// Font files to try. A missing file is skipped and egui's own font is used.
pub fn font_files() -> Vec<(PathBuf, FontUse)> {
    if cfg!(target_os = "android") {
        // Roboto ships with Android and includes the rupee sign. Android has no static bold Roboto,
        // so bold text uses the regular one.
        let folder = PathBuf::from("/system/fonts");
        return vec![
            (folder.join("RobotoStatic-Regular.ttf"), FontUse::Regular),
            (folder.join("RobotoStatic-Regular.ttf"), FontUse::Bold),
            (
                folder.join("NotoSansSymbols-Regular-Subsetted.ttf"),
                FontUse::Fallback,
            ),
            (folder.join("NotoSerif-Bold.ttf"), FontUse::Display),
            (
                folder.join("NotoSansDevanagari-VF.ttf"),
                FontUse::Script(&["hi", "mr"]),
            ),
            (
                folder.join("NotoSansDevanagariUI-VF.ttf"),
                FontUse::Script(&["hi", "mr"]),
            ),
            (
                folder.join("NotoSansBengali-VF.ttf"),
                FontUse::Script(&["bn"]),
            ),
            (
                folder.join("NotoSansBengaliUI-VF.ttf"),
                FontUse::Script(&["bn"]),
            ),
        ];
    }
    match std::env::var_os("WINDIR") {
        Some(windows) => {
            let folder = PathBuf::from(windows).join("Fonts");
            vec![
                (folder.join("segoeui.ttf"), FontUse::Regular),
                (folder.join("seguisb.ttf"), FontUse::Bold),
                (folder.join("georgiab.ttf"), FontUse::Display),
                (folder.join("Nirmala.ttc"), FontUse::Script(INDIAN)),
            ]
        }
        None => Vec::new(),
    }
}

/// Where the login session is kept. On Windows it is Windows Credential Manager. On Android it is a
/// file in the app's private folder, which other apps cannot read. The password is never saved.
pub mod session {
    #[cfg(windows)]
    mod imp {
        const VAULT: &str = "Monify native app";

        fn entry(server: &str) -> Result<keyring::Entry, keyring::Error> {
            keyring::Entry::new(VAULT, server)
        }
        pub fn get(server: &str) -> Option<String> {
            entry(server).and_then(|entry| entry.get_password()).ok()
        }
        pub fn set(server: &str, token: &str) -> bool {
            entry(server)
                .and_then(|entry| entry.set_password(token))
                .is_ok()
        }
        /// True if nothing is saved afterwards.
        pub fn remove(server: &str) -> bool {
            matches!(
                entry(server).and_then(|entry| entry.delete_credential()),
                Ok(()) | Err(keyring::Error::NoEntry)
            )
        }
        pub const WHERE: &str = "Windows Credential Manager";
    }

    #[cfg(not(windows))]
    mod imp {
        use std::path::PathBuf;

        fn file(server: &str) -> Option<PathBuf> {
            // One file per server address, named with only letters and digits.
            let name: String = server.chars().filter(char::is_ascii_alphanumeric).collect();
            Some(
                super::super::data_dir()?
                    .join("sessions")
                    .join(format!("{name}.token")),
            )
        }
        pub fn get(server: &str) -> Option<String> {
            std::fs::read_to_string(file(server)?)
                .ok()
                .map(|text| text.trim().to_string())
        }
        pub fn set(server: &str, token: &str) -> bool {
            let Some(path) = file(server) else {
                return false;
            };
            path.parent()
                .map_or(Ok(()), std::fs::create_dir_all)
                .and_then(|()| std::fs::write(&path, token))
                .is_ok()
        }
        pub fn remove(server: &str) -> bool {
            match file(server) {
                Some(path) => match std::fs::remove_file(path) {
                    Ok(()) => true,
                    Err(error) => error.kind() == std::io::ErrorKind::NotFound,
                },
                None => true,
            }
        }
        pub const WHERE: &str = "this app's private storage";
    }

    pub use imp::{WHERE, get, remove, set};
}

/// Whether workspace tools (screener, scripts, vault and so on) can open. They open in Microsoft Edge
/// windows on Windows, and are not available in the Android app.
pub const HAS_TOOLS: bool = cfg!(windows);

/// True when Windows has "Animation effects" turned off, or MONIFY_REDUCED_MOTION=1 is set. Android passes its own
/// setting through `Hooks::reduced_motion`. KellyOS then skips the films and shows each screen's last frame.
pub fn reduced_motion() -> bool {
    let forced = std::env::var("MONIFY_REDUCED_MOTION").is_ok_and(|v| v == "1");
    #[cfg(windows)]
    return forced || windows_animations_off();
    #[cfg(not(windows))]
    forced
}

#[cfg(windows)]
#[allow(unsafe_code)]
fn windows_animations_off() -> bool {
    const SPI_GETCLIENTAREAANIMATION: u32 = 0x1042;
    #[link(name = "user32")]
    unsafe extern "system" {
        fn SystemParametersInfoW(action: u32, param: u32, value: *mut core::ffi::c_void, ini: u32) -> i32;
    }
    let mut on: i32 = 1;
    // SAFETY: SPI_GETCLIENTAREAANIMATION writes one BOOL into the pointer, which points at a live i32.
    let ok = unsafe { SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, (&raw mut on).cast(), 0) };
    ok != 0 && on == 0
}
