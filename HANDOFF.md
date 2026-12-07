# Handoff

> Generated: 2026-12-04 (afternoon, IST)
> Project: Monify — `C:\Users\begin\market-edge-app` (private GitHub repo Archemasachika7/monify)
> Session summary: Built Monify's native Rust app for Android (same egui code as Windows) and the "Paper, Ink, Promise" 3D films, intro, interactive tour; then cloned Market Lab next to it.

## Goal

The owner wants Monify (a paper-trading app with virtual money: NSE/BSE + US stocks, quant practice) to feel launch-ready on **Windows and Android as truly native apps** (Rust + egui, no web view), with a creative, money-themed motion story: a launch film, an auth screen, a "money comes into your wallet" film after login/sign-up, welcome screens and an interactive step-by-step tutorial. The owner gives creative freedom and likes a philosophical voice ("What is money? Paper, ink and a promise."). They also just had `heysanjeevv/market-lab` cloned to `C:\Users\begin\market-lab`; the intended use is **not stated yet** — ask before doing anything with it.

## Current State

**Working (all uncommitted, on local branch `feature/native-login-zoom`, created from `main` at 7af6f40):**
- Shared Rust app: `native/desktop` is now a library (`src/lib.rs`, `run(options, Hooks)`) plus the Windows `main.rs`. `native/android` is a cdylib (`android_main`, NativeActivity, no Java).
- Films, all drawn in 3D by `native/desktop/src/film3d.rs` (own perspective projection, no 3D crate): launch film (first open only), blank-note auth card, 3D wallet film after login/sign-up, three promises (first sign-up), interactive watermark tour (5 steps, each completed by a real action). Help → "Play the intro" / "Take the tour".
- Checks: `cargo test` 16 pass; clippy clean for Windows and for `x86_64-linux-android`.
- Release builds exist: `native/target/release/monify.exe` (9.6 MB) and `native/target/apk/release/Monify-native.apk` (12.8 MB, ARM64 + x86-64, debug-key signed, owner testing only).
- Verified: Windows via off-screen PrintWindow frames of every film; Android emulator end-to-end: fresh install → launch film → sign-up → wallet film → 3 promises → tour step 1 completed by typing `TCS VOL`.

**Not done / not verified:**
- No real phone test (emulator only; cold start ≈ 6 s with software GL).
- On Windows, real login through the form not run (film tested via `MONIFY_TEST_FILM`). Android tested the real path.
- Not built from `native/MOTION_STORY.md`: haptics, reduced-motion detection (Windows SPI_GETCLIENTAREAANIMATION / Android ANIMATOR_DURATION_SCALE), logout film.
- Nothing committed or pushed. Last question to the owner ("commit to feature/native-login-zoom?") was not answered; they asked for this handoff instead.
- Market Lab cloned only: not run, Python deps not installed.

## Files in Play

| File | Why It Matters |
|------|---------------|
| `native/MOTION_STORY.md` | The script, treatment and rules for all films. Read first for any motion work. |
| `native/desktop/src/film3d.rs` | 3D note renderer: `Camera::project`, `Note`, `Face`, `draw_note`, `draw_all`, `draw_quad`, `iris`, `rosette`, `pointer_tilt`, `caption`, `darken`. |
| `native/desktop/src/launch.rs` | Launch film "What is money?" (6.8 s); `seen()` uses `<data_dir>/intro-seen`. |
| `native/desktop/src/welcome.rs` | 3D wallet film; `Balance`, `indian()`/`western()`/`masked()` + tests. |
| `native/desktop/src/promises.rs` | Three promise stops; returns `Outcome::{Showing, Done, Tour}`. |
| `native/desktop/src/tour.rs` | Interactive tour: `Targets` (rects recorded by the app each frame), `Signals` (pane code, picks, orders, on_account). |
| `native/desktop/src/account.rs` | `blank_note()` 3D auth note; login form now in a ScrollArea; fields scroll into view on focus. |
| `native/desktop/src/app.rs` | Wires films/promises/tour, records tour targets, narrow (phone) layout, keyboard + insets hooks, `with_test_film()`. |
| `native/desktop/src/platform.rs` | Windows vs Android: data dir, fonts (`FontUse`), session storage (Credential Manager vs private file), `HAS_TOOLS`. |
| `native/desktop/src/lib.rs` / `main.rs` | Library entry `run()` + `Hooks {keyboard, insets}`; Windows main with `test-hooks` off-screen option. |
| `native/android/src/lib.rs` | `android_main`: data dir, crash file, soft-keyboard hook, system-bar insets via JNI `getRootWindowInsets` (cached 500 ms). |
| `native/android/build-apk.sh`, `AndroidManifest.xml` | APK build with aapt2/zipalign/apksigner (no Gradle). |
| `native/README.md`, `AI-START-HERE.md` | Updated docs ("Films and the tour", Android section, Open work). |
| `C:\Users\begin\market-lab` | Freshly cloned MIT Python NSE dashboard (`app.py`, `lab/`, `sm/`, `sx/`, `web/`, `requirements.txt`: numpy, pandas, tzdata; runs at http://localhost:8810). Purpose unknown. |

## What Has Been Tried (and Why It Failed)

### Colours via `Color32::linear_multiply`
- **Why it failed:** it also scales alpha, so notes and the wallet became see-through/invisible. Use `film3d::darken()` (keeps alpha 255).

### Camera pitch sign
- **Why it failed:** in `Camera::project`, a **positive** pitch looks down. A negative value pushed scenes to the bottom of the frame.

### Circular tour "hole"
- **Why it failed:** a circle around the 950-px command line covered the whole screen, so nothing dimmed. Now a rounded-rect window with four dim rects.

### Continuous `request_repaint()` on Android
- **Why it failed:** caused "Monify isn't responding" (ANR) on the emulator: endless frames starved input handling. Now repaint only while animating; idle motion capped (`request_repaint_after` 33 ms promises, 50 ms tour).

### `content_rect()` for Android safe area
- **Why it failed:** targetSdk 36 is edge-to-edge, so it covers the full screen. Insets come from JNI `getSystemWindowInsetTop/Bottom` instead (bottom includes the keyboard).

### accesskit on Android
- **Why it failed:** eframe: "`accesskit` feature is only available with `android-game-activity`". accesskit is now non-Android only; the one `accesskit_node_builder` call is `#[cfg(not(target_os = "android"))]`.

### Window captures from PowerShell
- **Why it failed:** PowerShell isn't DPI-aware, so PrintWindow cropped the 125%-scaled window. The capture script calls `SetProcessDpiAwarenessContext(-4)`.

### Shell quoting
- `node -e "…"` inside bash double quotes ate `$1`/backticks and blanked code. Write JS to a file with a quoted heredoc (`<<'EOF'`).

### adb typing
- `adb shell input text` dropped text after "@", and fixed tap coordinates broke when the keyboard moved the layout. Type in pieces and move between fields with Tab (keyevent 61), submit with Enter (66).

## Current Best Theory

The native motion work is complete for a first pass. The next value is (a) committing it, (b) a real-phone check, (c) the remaining plan items (reduced motion, haptics, logout film). Market Lab's role must come from the owner: likely either a reference for NSE features (Smart Money, Sector Map, swing backtests, research notes) or something to run side by side.

## Next Steps

1. Ask the owner what Market Lab is for before reading deeply or running it. Do not run `install.bat`/`run.bat` or `pip install` without approval.
2. Ask whether to commit the native work on `feature/native-login-zoom` (and whether to push that branch to `Archemasachika7/monify`). Never commit `.hallmark/` or `Launch-Monify-Branches.cmd`. End Claude commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
3. Rust builds (Git Bash):
   `export PATH="/c/msys64/ucrt64/bin:$HOME/.cargo/bin:$(echo "$PATH" | tr ':' '\n' | grep -viE '^/c/MinGW' | paste -sd:)"; export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER='C:\msys64\ucrt64\bin\gcc.exe'; cd native && cargo test --offline --locked --profile quick`
   APK: `cd native && android/build-apk.sh quick` (or `release`; release takes ~20 min, run in background).
4. Film test on Windows: build with `--features test-hooks --target-dir target/hooks`, run with `MONIFY_TEST_OFFSCREEN=1 MONIFY_TEST_FILM=launch|login|signup|promises|tour MONIFY_SERVER=http://127.0.0.1:8796` and a temp `APPDATA`.
5. Android test: emulator `MonifyTest` headless: set `ANDROID_SDK_ROOT`, run `emulator -avd MonifyTest -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -port 5584`; `adb reverse tcp:8793 tcp:8796`; test server = launch config `desk-api` (port 8796, separate PGlite `./.data/pglite-preview`).
6. Optional builds from MOTION_STORY.md: reduced motion, Android haptics (JNI `performHapticFeedback`), logout film.

## Key Constraints

- Ask before committing, pushing, deploying, downloading or installing. Keep the repo private. `main` must not be deployed.
- ChatGPT/Codex may edit the same folder: run `git status` first; never revert changes you did not make.
- Design: no gradients/glow/glass, no navy or amber (owner said it looks AI-made). Green/red only for gains/losses; lime `#dfe650` for focus/main action. Notes are Monify's own design: never copy real banknotes. Always say "practice/virtual money"; never imply profit.
- In-app motion 150–250 ms; long animations only at the doors (launch, auth, wallet film, promises, tour). Everything skippable.
- Native app connects only to `127.0.0.1` (Android via `adb reverse`). Never open two servers on one PGlite folder. Don't open `.env` / `.env.logos`.
- Windows tests: off-screen windows only, temp `APPDATA`; never use the owner's mouse/keyboard.
- The Claude browser pane may run at 0 fps; test animation in headless Chrome or native captures.
- Owner writes in casual, sometimes Hinglish English; reply in simple English.

## Update — Market Lab review and new skills (later on 2026-12-04)

**Skills installed** in `~/.claude/skills` (owner asked): `react-bits` (community skill from akillness/jeo-skills, MIT; one helper `scripts/fetch-docs.sh` that only curls React Bits' public README) and `motionsites-web-builder` (Motionsites-AI/claude-skill; MIT instructions, example prompts/media © MotionSites: OK to build sites, not to resell). Motion's own AI kit (`motion` skill, `motion:*` plugin) was already installed. Verdict for the website: **nothing needed now**. The site uses `motion` + `lenis` + hand-written WebGL; most React Bits pieces pull in GSAP/three/OGL and many use gradients or glow (owner rule: none). MotionSites' templates lean on gradient/video heroes and would override the owner-approved "Printed money" landing. Useful only as references: MotionSites `references/review.md` (screenshot QA checklist) and `references/craft.md`.

**Market Lab** (`C:\Users\begin\market-lab`, MIT, Python, read-only review, nothing run). Owner wants ideas that can go into the Windows exe, Android app and website, then to build the chosen ones. Ranked:
1. **High — chart structure overlay** (pure OHLC maths, rebuild from method, Yahoo bars): swings HH/HL/LH/LL (`sm/structure.py swings/label_swings`), BOS/CHoCH (`structure_events`), fair-value gaps (`sm/smc.py fvgs`), order blocks, VWAP, previous-day high/low, opening-range sweeps. Put the maths in `native/engine` (Rust) + `src/lib`, and draw it on the GP chart (native `panels.rs`/`charts.rs`, web chart). Present as "what the chart did", never as signals.
2. **High — honest backtests** for `src/lib/strategy.ts` + engine: stop checked before target inside a bar, gap-through-stop fills at the open, results in R net of Indian delivery/MIS costs, in-sample/out-of-sample split, and testing shorts by running long rules on a mirrored chart (`lab/features.py mirror`). (Next-open entry already exists in Monify.)
3. **Medium — Regime panel** next to VOL: ATR percentile (260 bars), efficiency ratio ER10, Nifty EMA50/200 trend and slope, India VIX level and 5-day change (`lab/regime.py`, `structure.regime`), from Yahoo `^NSEI`, `^INDIAVIX`.
4. **Medium — Sector map** vs Nifty (today/week/month) using Yahoo sector indices and a hand-made membership list, not NSE classification (`sx/universe.py sector_series` = median rebased path).
5. **Medium — Quant Gym**: walk-forward rotation (`lab/adaptive.py`) and K-slot portfolio simulator (`lab/swing_pf.py`) as lessons about overfitting, not returns.
6. **Low**: swing-rule catalogue as Gym exercises; gap study.
**Do NOT take**: anything using NSE endpoints (Smart Money live tape, holidays, NSE classification, filings), the research note's 0–100 score / "Strong/Weak" grades / SWOT, or the "tomorrow's buy list" — advice-like or NSE. Google News RSS isn't licensed for redistribution. If any Market Lab code or text is copied, keep its MIT notice. Market Lab's own issues (don't copy): unchecked `sym` path into `pd.read_pickle`, no Host/Origin check, fake browser UA polling NSE every 15 s, no SRI on CDN script.

**Next step:** ask the owner which of items 1–6 to build first (recommend 1 + 2), then implement in Rust engine + web, with tests, in both apps and the site.

## Memory Pointers

- Memory files: `C:\Users\begin\.claude\projects\C--Users-begin-market-edge-app\memory\` → `native-apps.md` (Android build/test gotchas), `monify-landing-motion.md` (owner's design preferences), `desk-local-testing.md`.
- Searches worth re-running: `Paper Ink Promise native films`, `Monify Android NativeActivity insets`.

## Update 2026-12-04: all six Market Lab ideas built (uncommitted)

- Chart structure: `native/engine/src/structure.rs` + `src/lib/structure.ts` (same tests on the same 13-bar chart). Overlay on GP price chart, web (`src/components/desk/SecurityPanels.tsx`, "Structure" checkbox) and native (`native/desktop/src/charts.rs` `structure_marks`, `panels.rs` checkbox). Shows only the latest 10 swings, 4 breaks, 6 open gaps to stay readable.
- Honest backtests: stops/targets, R multiples, gap-through-stop, flipped chart, in-sample/unseen split (`src/lib/strategy.ts`, `Scripts.tsx`).
- Market mood: `regime.rs` / `regime.ts` (EMA50/200 trend, 10-day directness, ATR14 rank over 260 sessions, VIX level/5-day change/rank). Panel code `MOOD` on web (`src/components/desk/MoodPanels.tsx`) and native (`native/desktop/src/mood.rs`). Trend word uses neutral ink, not green/red.
- Sectors: `SECT` panel, sector return minus index over 1/5/21 shared sessions. India: ^NSEBANK, ^CNXIT, ^CNXAUTO, ^CNXPHARMA, ^CNXFMCG, ^CNXMETAL, ^CNXENERGY, ^CNXREALTY, ^CNXPSUBANK, ^CNXINFRA (^CNXMEDIA and ^CNXFIN have no Yahoo history). US: SPDR sector ETFs vs ^GSPC. `marketOf`/`market_of` now treat ^CNX* and ^INDIAVIX as India.
- Gym (web only; native has no Gym): `src/lib/gymLab.ts` + drills `Rotation.tsx` (top-K rotation, costs, 30-market spread), `ChartReading.tsx` (`SwingQuiz`, `GapStudy`), `Candles.tsx`. All on random made-up markets.
- Checks: `npm test` 106/106 (plus new structure, regime, gymLab tests), tsc, eslint, cargo test + clippy clean. Verified in browser preview (desk-api/desk-web, throwaway local account in `.data/pglite-preview`).
- Kronos (Tsinghua, MIT, mini/small/base public, large not released) and Amazon Chronos-2 (Apache-2.0) researched; not installed. Both need Python + PyTorch, which this machine does not have.

## Update 2026-12-04 (evening): native opening trip

- `native/desktop/src/journey.rs` ports the web landing's 3D trip (`src/components/landing/marketWorld.ts` + `LandingJourney.tsx`) to Rust: same 7 block formations, mulberry32 seeds, camera path, words, route bar and labels. The three WebGL2 shaders run unchanged apart from an `origin` uniform, via an egui_glow paint callback (`#version 330 core` on Windows, `300 es` on Android). Keep the two files in step.
- It replaces the flat launch film on first open and from Help → Play the intro. If the GPU is below GL 3.3 / GLES 3, `journey::failed()` switches to `launch.rs`.
- Needs `depth_buffer: 24` (set in `main.rs` and `android/src/lib.rs`); Windows also uses 4× MSAA.
- `lib.rs` now uses `#![deny(unsafe_code)]` (was forbid) so that `journey.rs` alone can `allow` it for glow calls.
- Fonts: Georgia Bold (Windows) / Noto Serif Bold (Android) stand in for the web's Rozha One, which is not on this PC. Nirmala UI draws the eight Indian-language lines; on Android only languages whose Noto font loads are shown.
- Also fixed: SECT bars no longer overlap their numbers; structure labels stay inside the chart and skip overlaps (breaks first).
- Test: `MONIFY_TEST_FILM=journey MONIFY_TEST_TIME=<stop or fraction>` with `--features test-hooks`.
- Swipes: each swipe (touch or mouse drag over 4% of the screen) moves exactly one stop. Press and release are read from the input events, because the emulator's slow software GPU can deliver both inside one frame, where `dragged()` never fires. Checked on the MonifyTest emulator (stops 1 → 2 → 3).
- Emulator "System UI / Pixel Launcher isn't responding" boxes come from `-gpu swiftshader_indirect`, not from Monify.

## Update 2026-12-04 (evening): CLI terminal animation

- `public/cli/monify.mjs`: `help` opens with a braille rosette while "What is money?" types itself out; requests show a small candle strip on stderr while waiting.
- Only in a real terminal: off when piped, with `--json`, `NO_COLOR` or `MONIFY_MOTION=off`; `MONIFY_MOTION=on` forces it. Cursor is restored on Ctrl+C.
- AI connections ("MCP") show off when a server starts without `MONIFY_MCP` (default off, by design). Local test servers in `.claude/launch.json` set `paper`; review-api sets `off`.

## Update 2026-12-05: NEWS and ASK panels (uncommitted)

- Server: `server/news.ts` (`GET /api/news?symbol=`) and `server/assistant.ts` (`POST /api/assistant`), wired in `server/index.ts`. `/api/setup` now reports `news` and `assistant` booleans.
- News is off unless `MONIFY_NEWS_KEY` is set (`MONIFY_NEWS_PROVIDER=marketaux` default, or `finnhub`). Only headline, source, time and an http(s) link are kept; 15-minute cache per symbol. Finnhub free = personal use only and US/Canada company news only; read Marketaux's terms before any public launch.
- The AI bot is off unless `MONIFY_AI_BASE_URL`, `MONIFY_AI_KEY`, `MONIFY_AI_MODEL` are all set (any OpenAI-compatible API: OpenRouter `:free` models incl. DeepSeek, Groq; plain http only for localhost such as Ollama). DeepSeek's own API is paid. It is sent only public facts (symbol, chart numbers worked out on the server, headlines), never account data. A system prompt forbids buy/sell/hold, targets and predictions, and the server adds a fixed practice-only footer. 20 questions per user per hour, 2,000 characters, 20-second timeout; `<think>` blocks are stripped.
- Panels `NEWS` and `ASK`: web `src/components/desk/NewsPanels.tsx` (+ `desk.css`, `desk.ts`, `api.ts`, `Desk.tsx`), native `native/desktop/src/news.rs` (+ `api.rs` `news()/ask()`, `store.rs` state, `panels.rs`, `workspace.rs`).
- Tests: `tests/newsAssistant.test.ts` (7). Checked end to end against a stand-in AI on 127.0.0.1:8897 (`.claude/launch.json` entries `fake-ai`, `ask-api`, `ask-web`).

## Update 2026-12-05: MODEL – FORECAST (uncommitted)

- Model: IBM Granite TinyTimeMixer r2, 512 days in → 96 out, Apache-2.0 (notice in `native/engine/models/NOTICE.txt` and `public/models/NOTICE.txt`). The ONNX file (3.3 MB, SHA-256 c8c9bee8…a7f1) was exported by `.github/workflows/export-models.yml` + `tools/models/export_ttm.py`, which live only on the pushed branch `model-export` (run 47550347933). Export matched PyTorch to 1.1e-6; `ttm-reference.json` holds the reference cases.
- Prices are divided by the last close before the model and multiplied back after.
- Honesty: the band is the 10th–90th percentile of actual/guess over 20 past windows of the same stock, 5 days apart. The record compares the model's average miss with "no change" and shows the direction hit-rate. It shows 20 trading days and needs 627 daily closes (server range `5YD`, added to `server/market.ts`).
- Native: `native/engine/src/forecast.rs` (tract-onnx =0.23.11, engine feature `forecast`, model embedded with include_bytes!). The desktop GP chart has a "MODEL – FORECAST" checkbox (off by default) in `panels.rs`; it loads 5YD on a background thread, and `charts::candles` draws a dashed ink guess and a dotted muted range past the last bar.
- Web: `src/lib/forecast.ts` (same maths; onnxruntime-web 1.31.1 loaded lazily as `onnxruntime-web/wasm`, one thread) and a checkbox in `SecurityPanels.tsx`. The CSP now allows `'wasm-unsafe-eval'` (server/index.ts) for the WebAssembly runtime.
- Tests: `tests/forecast.test.ts` (4) and engine tests (match the reference within 1e-3, band contains the guess, short history refused).
