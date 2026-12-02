# Monify test apps

These Windows and Android apps are **for the owner's own testing only**. They open Monify running on your PC, not the public site. Do not share or publish them. First, the legal questions in [FEATURE_PLAN.md](../FEATURE_PLAN.md) need answers, and the apps need proper signing.

## Test results (29 November 2026)

| App | Result |
|---|---|
| Windows, portable | Passed: the "not running" screen, rejecting another program on the port, sign-up, staying signed in after a normal close, eight main pages, a Desk command, demo order requests and blocking other sites |
| Windows installer | Passed: installing, opening Monify, blocking another site and uninstalling. A registry entry was left behind |
| Android | Built and settings checked, but not run. It needs a phone or a working emulator |

## Get the apps

The private Rust Android build for ARM64 and x86-64 is available from [the Android Rust build](https://github.com/Archemasachika7/monify/actions/runs/46495854286). Extract `Monify-android-rust.apk` from the artifact. The desktop Rust bundle includes the server and starts with `Start-Monify.cmd`. Extract the entire Windows ZIP first. Its practice profile lives in `%LOCALAPPDATA%\Monify\RustApp`. An optional local `.env` beside the launcher supplies broker data credentials. The Android app uses this server over USB on port 8793.

GitHub builds them when app files change on `feature/price-checks-and-reports`. In the private repository, open **Actions > Build test apps**, choose the latest successful run, and download the files under **Artifacts**. GitHub deletes them after 14 days. `SHA256SUMS.txt` lets you check that the files were not changed after they were built.

## Start Monify on your PC

Stop any other Monify server that uses the same database. In PowerShell, go to the main project folder and run:

```powershell
npm run build
$env:MONIFY_HOST = '127.0.0.1'
$env:PORT = 8793
node --env-file=.env --import tsx server/index.ts
```

`MONIFY_HOST` keeps the server off your Wi-Fi network. Do not leave it out: Windows Firewall may let other devices connect to Node.js, even on public Wi-Fi. Keep this window open while you use either app.

## Windows

Run `Monify-test-windows-portable.exe` to try the app without installing it, or use `Monify-test-windows-setup.exe` to install it for your Windows account. Both need Microsoft Edge WebView2, which most Windows 10 and 11 PCs already have. The installer can download it if needed.

The apps are not signed, so Windows may show a warning. Only run files you downloaded from your own private repository.

The window cannot open other websites, so outside links will not work. Close the app normally. In one test, the login was lost when the app was force-closed right after sign-up.

After uninstalling, a harmless registry entry with the old install folder can remain at `HKCU\Software\Monify`.

## Android

The Rust-enabled test build uses the shared `monify-engine` for the Desk's **MC** panel. It supports ARM64 phones and x86-64 Android emulators. The panel shows when scenarios were calculated on the device with Rust. The APK loads the web app from your PC, so run `npm run build` at the project root to serve the updated panel.

To build the Rust-enabled APK locally, install the Android NDK and use Rust 1.92 or newer. Set `ANDROID_NDK_HOME` to the installed NDK directory if it is outside the Android SDK. Then, from `apps/android`:

```powershell
rustup target add aarch64-linux-android x86_64-linux-android
npm ci
npm run prepare-android
npm run build:rust
cd android
.\gradlew.bat assembleDebug
```

Use `npm run sync-android` in place of `npm run prepare-android` if the generated Android project already exists. Gradle writes the APK to `android/app/build/outputs/apk/debug/app-debug.apk` under `apps/android`.

1. Turn on USB debugging on your phone, connect it to your PC, and approve the PC on your phone.
2. Install the app, then link the phone to Monify on your PC:

   ```powershell
   adb install Monify-test-android.apk
   adb reverse tcp:8793 tcp:8793
   ```

3. Open **Monify Test**. Run the `adb reverse` command again each time you reconnect the phone.

Unencrypted connections are allowed only to `127.0.0.1`, and Android backups are off. Each build uses a new temporary signing key. Before installing a newer build, uninstall the old one with `adb uninstall app.monify.test`.

When you finish testing, disconnect the phone and turn off USB debugging.
