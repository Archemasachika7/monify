//! Starts KellyOS's native Rust app on Android. Android loads `libmonify_android.so` in a NativeActivity
//! and calls `android_main`. Everything else is the shared app in `monify-desktop`.
//!
//! The app connects only to `127.0.0.1:8793`. On a phone that is KellyOS running on your PC, reached
//! through `adb reverse tcp:8793 tcp:8793`, so nothing goes over Wi-Fi.
#![cfg(target_os = "android")]

use android_activity::AndroidApp;
use jni::{jni_sig, jni_str};
use std::cell::Cell;
use std::io::Write;
use std::time::{Duration, Instant};

/// The height of the status bar (top) and navigation bar (bottom), in pixels, from Android's window
/// insets. Apps that target Android 15 or later are drawn under these bars, so the app leaves room.
fn system_bars(app: &AndroidApp) -> jni::errors::Result<[i32; 2]> {
    // SAFETY: both pointers come from android-activity and stay valid while the app runs.
    let vm = unsafe { jni::JavaVM::from_raw(app.vm_as_ptr().cast()) };
    vm.attach_current_thread(|env| {
        // SAFETY: the activity pointer is a live global reference owned by android-activity.
        let activity =
            unsafe { jni::objects::JObject::from_raw(env, app.activity_as_ptr().cast()) };
        let window = env
            .call_method(
                &activity,
                jni_str!("getWindow"),
                jni_sig!("()Landroid/view/Window;"),
                &[],
            )?
            .l()?;
        let decor = env
            .call_method(
                &window,
                jni_str!("getDecorView"),
                jni_sig!("()Landroid/view/View;"),
                &[],
            )?
            .l()?;
        let insets = env
            .call_method(
                &decor,
                jni_str!("getRootWindowInsets"),
                jni_sig!("()Landroid/view/WindowInsets;"),
                &[],
            )?
            .l()?;
        if insets.is_null() {
            return Ok([0, 0]);
        }
        // These include the on-screen keyboard at the bottom, so text fields stay above it.
        let top = env
            .call_method(
                &insets,
                jni_str!("getSystemWindowInsetTop"),
                jni_sig!("()I"),
                &[],
            )?
            .i()?;
        let bottom = env
            .call_method(
                &insets,
                jni_str!("getSystemWindowInsetBottom"),
                jni_sig!("()I"),
                &[],
            )?
            .i()?;
        Ok([top, bottom])
    })
}

/// True when the phone's "Remove animations" setting is on (animator duration scale 0).
fn animations_off(app: &AndroidApp) -> jni::errors::Result<bool> {
    // SAFETY: both pointers come from android-activity and stay valid while the app runs.
    let vm = unsafe { jni::JavaVM::from_raw(app.vm_as_ptr().cast()) };
    vm.attach_current_thread(|env| {
        // SAFETY: the activity pointer is a live global reference owned by android-activity.
        let activity =
            unsafe { jni::objects::JObject::from_raw(env, app.activity_as_ptr().cast()) };
        let resolver = env
            .call_method(
                &activity,
                jni_str!("getContentResolver"),
                jni_sig!("()Landroid/content/ContentResolver;"),
                &[],
            )?
            .l()?;
        let name = env.new_string("animator_duration_scale")?;
        let scale = env
            .call_static_method(
                jni_str!("android/provider/Settings$Global"),
                jni_str!("getFloat"),
                jni_sig!("(Landroid/content/ContentResolver;Ljava/lang/String;F)F"),
                &[
                    jni::objects::JValue::Object(&resolver),
                    jni::objects::JValue::Object(&name),
                    jni::objects::JValue::Float(1.0),
                ],
            )?
            .f()?;
        Ok(scale == 0.0)
    })
}

// Android finds this function by name, so it must not be renamed by the compiler.
#[unsafe(no_mangle)]
fn android_main(app: AndroidApp) {
    if let Some(folder) = app.internal_data_path() {
        // A crash message is kept in the app's private folder, because Android hides normal error output.
        let crash_file = folder.join("last-crash.txt");
        std::panic::set_hook(Box::new(move |info| {
            if let Ok(mut file) = std::fs::File::create(&crash_file) {
                let _ = writeln!(file, "{info}");
            }
        }));
        monify_desktop::platform::set_data_dir(folder);
    }
    let reduced_motion = animations_off(&app).unwrap_or(false);
    let keyboard_app = app.clone();
    let insets_app = app.clone();
    let options = eframe::NativeOptions {
        android_app: Some(app),
        persist_window: false,
        // The opening trip draws 3D blocks, which need a depth buffer.
        depth_buffer: 24,
        ..Default::default()
    };
    let hooks = monify_desktop::Hooks {
        reduced_motion,
        keyboard: Some(Box::new(move |show| {
            if show {
                keyboard_app.show_soft_input(true);
            } else {
                keyboard_app.hide_soft_input(true);
            }
        })),
        insets: Some(Box::new({
            // Asking Java every frame is slow, so the answer is kept for half a second.
            let saved = Cell::new(([0.0f32; 2], None::<Instant>));
            move || {
                let (bars, at) = saved.get();
                if at.is_some_and(|at| at.elapsed() < Duration::from_millis(500)) {
                    return bars;
                }
                let bars = system_bars(&insets_app).map_or(bars, |[top, bottom]| {
                    [top.max(0) as f32, bottom.max(0) as f32]
                });
                saved.set((bars, Some(Instant::now())));
                bars
            }
        })),
    };
    if let Err(error) = monify_desktop::run(options, hooks) {
        panic!("KellyOS could not start: {error}");
    }
}
