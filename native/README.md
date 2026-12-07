# KellyOS native apps

- `engine`: KellyOS's calculations, Desk commands and trading-day rules in Rust. It uses no outside libraries, so every native app can share it.
- `desktop`: the app itself, as a library plus the Windows program. Its screens are drawn in Rust with `egui` and the graphics card, with no web view.
- `android`: starts the same app on Android in a NativeActivity. No Java code and no web view.

The Windows app is **for the owner's own testing only**. It is not signed. Do not share or publish it until the legal questions in [FEATURE_PLAN.md](../FEATURE_PLAN.md) are answered.

## Run it

1. Start KellyOS on your PC. Follow "Start KellyOS on your PC" in [apps/README.md](../apps/README.md).
2. Open `native/target/release/monify.exe`. If it is missing, build it first.

The Desk works without logging in. Log in on the Account page to see your portfolio, watchlist and demo orders. Press F1 for the commands and keys.

## What it has

- **Desk:** GP, VOL, DIST, MC, PAIR, CORR and OV, in 1, 2 or 4 panes. The layout is saved in `%APPDATA%\KellyOS\native-desk.json`.
- **Account:** create an account, sign in, edit the watchlist, review balances and holdings, and confirm demo orders.
- **Tools:** the research terminal, scripts, Python lab, AI connections and personal vault open in dedicated Microsoft Edge windows using the local server. Sign in there once. MON, MAP and DES require the optional NSE feed.

## Films and the tour ("Paper, Ink, Promise")

The story, script and rules are in [MOTION_STORY.md](MOTION_STORY.md). Everything is drawn in real 3D perspective by `desktop/src/film3d.rs` (no 3D library), the same on Windows and Android. Every film can be skipped with any click, tap or key.

| Piece | When | File |
|---|---|---|
| Opening trip, "What is money?" (7 stops: scroll, swipe or arrow keys) | First open; Help → Play the intro replays it. The web landing's 3D market, ported with the same WebGL shaders to OpenGL 3.3 / GLES 3 | `journey.rs` |
| Launch film, "What is money?" (6.8 s) | Only if the GPU cannot draw the trip | `launch.rs` |
| Blank note on the login card | Login page: tilts to the pointer, turns over for Create account, inks your name, stitches the password thread, creases on a wrong password | `account.rs` |
| Wallet film (6.5 s) | After logging in or signing up | `welcome.rs` |
| Three promises | After a first sign-up | `promises.rs` |
| Watermark tour (5 steps, each done for real) | After the promises, or Help → Take the tour | `tour.rs` |

Test one directly with the `test-hooks` feature and `MONIFY_TEST_FILM=journey` (add `MONIFY_TEST_TIME=2.5` to start between stops 3 and 4), `launch`, `login`, `signup`, `promises` or `tour` (with `MONIFY_TEST_OFFSCREEN=1` on Windows).

## Android

The Android app is the same Rust code. On a phone it shows one pane at a time (P1 to P4 switch panes), hides the market list behind **Markets**, and asks Android for the on-screen keyboard when a text field is in use. Workspace tools (screener, scripts, vault) are Windows-only. The login session is kept in a file in the app's private storage; the password is never saved.

It connects only to `127.0.0.1:8793`. Start KellyOS on your PC, connect the phone over USB, and run `adb reverse tcp:8793 tcp:8793`.

Build it in Git Bash from `native/`:

```bash
android/build-apk.sh quick     # or: release
```

This needs the Rust targets `aarch64-linux-android` and `x86_64-linux-android`, the Android NDK (r30, in `Sdk/ndk/30.0.16248370`), and SDK build-tools 36 and platform 36. It uses Android's own tools (aapt2, zipalign, apksigner) and no Gradle, and writes `target/apk/<profile>/KellyOS-native.apk` with ARM64 and x86-64 libraries. It is signed with the standard Android debug key, so it is for the owner's own testing only.

## Safety

- It connects only to `127.0.0.1`, ignores proxies and does not follow redirects. `MONIFY_SERVER` can change the port, but not the address.
- It checks that KellyOS is answering before it logs in, checks a saved login or loads prices. This catches other programs using the port by mistake. It cannot catch a program that deliberately copies KellyOS's reply.
- It never saves your password. Windows Credential Manager keeps the login session. Logging out ends the session on the server and removes it from Windows. If the server session cannot be ended, the app tells you.
- A confirmed demo order gets a request ID. If the reply is missing, **Review order to retry** shows the same order and reuses that ID after you confirm it again. Pending retries last while your account is open in this app. The server must support request IDs before this version can send demo orders.
- The connection is not encrypted. Before it can use a server on another computer, it needs HTTPS and a login that can be revoked for each device.

## Build and test

This needs Rust 1.92 or newer (tested with 1.100.1, GNU version) and MSYS2's UCRT64 GCC. Rust is installed without changing PATH, so set these first in PowerShell. They last until you close the window:

```powershell
$env:PATH = "C:\msys64\ucrt64\bin;$env:USERPROFILE\.cargo\bin;$env:PATH"
$env:CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER = 'C:\msys64\ucrt64\bin\gcc.exe'
cd native
```

Then run the command you need:

| Command | What it does |
|---|---|
| `cargo build --offline --locked --profile quick -p monify-desktop` | Makes a test build in `target/quick`. This takes less than a minute after the first build |
| `cargo build --offline --locked --release -p monify-desktop` | Makes the fully optimised app in `target/release`. The last builds took 3 to 6 minutes |
| `cargo test --offline --locked --profile quick` | Runs the Rust tests |
| `cargo clippy --offline --locked --profile quick --all-targets -- -D warnings` | Checks the Rust code |

Close the app before you build it again. `Cargo.lock` sets the exact library versions. With `--offline`, missing libraries cause the build to stop. Ask the owner before downloading them.

The 30 November retry change passed all 14 Rust tests and the offline quick Windows build. The native retry screen still needs a window test. The existing lockfile already contained the `getrandom` crate used for the new IDs.

After changing `src/lib/quant.ts`, the Desk commands in `src/lib/desk.ts`, or the helpers in `src/lib/terminalMath.ts` that the tests use, run this in the main project folder:

```powershell
npx tsx tests/engine/write.ts
```

It saves the new TypeScript results. Update the Rust engine until `cargo test` passes. `npm test` fails if the saved results are out of date.

## Results (29 November 2026)

These tests used one Windows 11 laptop with 12 processor threads, and Intel and NVIDIA graphics. Other PCs will differ.

**Same answers:** Rust matches TypeScript for 12,777 values and 54 commands and pair choices. The numbers are allowed to differ by up to 1 part in a billion, plus 0.00000000001. The largest scaled difference was about 7 parts in 100 trillion. When one expected value was changed on purpose, the test failed.

**Calculations:** both versions used the same made-up prices. Each time is the middle of 15 runs.

| Calculation | TypeScript | Rust | Rust is faster by about |
|---|---|---|---|
| Volatility cone | 14.97 ms | 0.50 ms | 30 times |
| VaR backtest | 9.42 ms | 0.025 ms | 377 times |
| 4,000 scenarios, 126 days | 91.1 ms | 7.4 ms | 12 times |
| 100,000 scenarios, 126 days | 2,576 ms | 92 ms | 28 times |
| Pair test | 1.04 ms | 0.12 ms | 9 times |
| Correlation, 12 stocks | 4.79 ms | 0.70 ms | 7 times |

Some of this speed comes from better methods, not just Rust. For example, the VaR test keeps its data sorted, and scenarios use every processor thread. On one thread, 100,000 scenarios took 202 ms. To compare them again, run `npx tsx tests/engine/bench.ts` in the main folder and `cargo run --locked --release --example bench` in `native`.

**Startup:** the app loads data while the window opens, because starting the graphics takes longer than loading prices. Prices were already saved by the server, and each time is the middle of 5 runs. A slow or first-time price download will take longer.

| App | What appears | Time |
|---|---|---|
| Native, before loading data early | Desk with prices | 1,947 ms |
| **Native now** | **Desk with prices** | **631 ms** |
| Web-view test app | Login page only | 892 ms |

The two apps show different pages and were timed in different ways, so this is only a rough comparison. The native time comes from checking pictures of its window. The web-view time comes from its browser.

**Memory:** the native app used 164 MB in one process with the full Desk open. The web-view app used 331 MB across seven processes for its login page. Native memory was measured before the startup change.

**App checks:** all 34 passed on the final build. They cover the main panels, commands, login and logout, demo orders, staying logged in after reopening, and connection problems. One starts another program on the port first and confirms that it receives only health checks. The account checks used a separate test server and a throwaway account. The checks did not cover a filled order, every chart control, other screen sizes, a full screen-reader test or other PCs.

An earlier login test stopped because its window closed. Windows recorded no crash, and the same test passed when it was run again. The cause is not known.
