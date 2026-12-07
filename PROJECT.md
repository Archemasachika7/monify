# KellyOS: the whole project in one file

Written by Claude on 7 December 2026, when the work branch `feature/native-login-zoom` was merged into `main`.
This is the summary. For the detailed notes, see:
- [AI-START-HERE.md](AI-START-HERE.md): rules and commands;
- [LAUNCH-PLAN.md](LAUNCH-PLAN.md): the owner's launch checklist;
- [handoff-monify.md](handoff-monify.md): the history;
- [FEATURE_PLAN.md](FEATURE_PLAN.md): the plan.

Two files are written for other AIs:
- [chatgpt.md](chatgpt.md) is for ChatGPT/Codex.
- [arena.md](arena.md) has design ideas.

## What KellyOS is

KellyOS is a practice trading and quant research app. Everything uses **virtual money**:
- an Indian demo account of ₹10,00,000;
- a US demo account of $10,000.

Nothing in KellyOS places real trades or moves real money. The name comes from the Kelly criterion, the formula for sizing bets. KellyOS was called **Monify** until 7 December 2026.

## What is in it

| Part | What it does | Where |
|---|---|---|
| Landing page | "Printed money" 3D scroll trip in hand-written WebGL2, the "What is money?" film moved by scrolling, an example practice account card (made-up figures), download cards | `src/pages/Landing.tsx`, `src/components/landing/` |
| Web app | Home dashboard, holdings, orders, watchlist, strategy scripts, backtests, IPO estimator, Quant Gym, vault | `src/pages/app/` |
| Theme | "Terminal": dark grid background, IBM Plex Mono numbers, lime (`#dfe650`) for focus and the main action, green and red only for gains and losses | `src/workspace.css`, `src/desk.css` |
| Market ticker | Moving strip with Nifty 50, Sensex, Bank Nifty, S&P 500, Nasdaq and USD/INR on every app page | `src/components/IndexTicker.tsx`, `server/market.ts` |
| Desk | Terminal-style workspace with a command line (`TCS VOL`), panes and news | `src/pages/app/Desk.tsx` |
| Charges and tax | "What you'd actually keep" after Indian brokerage, STT, fees and tax | `src/lib/keep.ts`, `native/engine/src/keep.rs` |
| Forecast | 1-week and 1-month **simulated** paths on every stock page, clearly marked as not advice. A floating Forecast button sets on/off, Quick (IBM Granite TTM in the browser) or Detailed (the hosted model; falls back to Quick when none is set up), saved per stock in the browser | `src/components/app/ForecastDock.tsx`, `src/lib/chartForecast.ts`, `server/forecastApi.ts`, `tools/forecast/` |
| Server | Hono on Node, Postgres in production or PGlite locally, sign-up and login, 60 orders a minute per account | `server/` |
| AI access | MCP server with API tokens, a Claude plugin, a terminal command | `server/mcp.ts`, `plugins/monify`, `public/cli/` |
| Rust engine | Risk, volatility, scenarios, options, pairs, charges; it matches the TypeScript results | `native/engine/` |
| Windows app | Fully native Rust and egui (no web view); KellyOS name, K icon and the same moving "Markets" ticker with USD/INR | `native/desktop/` |
| Android app | The same Rust app as a NativeActivity, built without Gradle | `native/android/` |
| Films | Landing films drawn in code, ending on the KellyOS logo | `video/`, `public/film/kellyos-*` |

## How to run it

```bash
npm install
npm run dev:server   # API
npm run dev          # website
npm test             # 128 tests
npm run lint         # 0 errors expected
```

Native apps: see [native/README.md](native/README.md). Use `cargo build --offline --locked --release -p monify-desktop` for Windows and `native/android/build-apk.sh release` for Android.

## Downloads on the landing page

The download buttons always point at this site's own `/downloads/<file>` address. The server looks for each installer in two places:
1. **The local downloads folder** (`MONIFY_DOWNLOADS`): `.data/downloads` on your computer. Git ignores it.
2. **The KellyOS Vercel Blob store** (`kellyos-downloads`, public, on the team "Archishman DAs' projects"). Antideploy refuses any upload over 28 MB, so the installers cannot ship with the site. The live server fetches them from the store and sends them on. Set `MONIFY_DOWNLOADS_URL=off` to stop this, or set it to another https address.

To release new builds, copy them under these names:
- `Monify-windows-setup.exe`, from `native/target/release/monify.exe`;
- `Monify-android.apk`, from `native/target/apk/release/Monify-native.apk`.

Put them in `.data/downloads` for local use. Upload them to the Blob store with the same names (Vercel dashboard → Storage → kellyos-downloads → Browser → Upload), replacing the old ones. The site needs no new deploy: it rechecks the store every 10 minutes.

Both apps connect to a KellyOS server **on the same computer** (port 8793). The landing page says this. A public download does not yet work on its own. See "Still open" below.

## Rules that never change

1. Virtual money only. No real trades, no crypto transactions, no buy/sell advice.
2. NSE live data stays **off** (`NSE_MCP` is unset). NSE's terms bar its use for paper trading.
3. Never print, commit or put real keys in `.env.example`. Never open `.env` or `.env.logos`.
4. No navy or amber colours: the owner said they look AI-made. No gradients or glow.
5. Claude and ChatGPT share this folder. Never revert work you did not make.
6. Ask the owner before pushing, deploying, downloading or installing anything.

## Internal names kept on purpose

The code still uses `monify` in these places:
- `MONIFY_*` settings;
- the `%APPDATA%\Monify` folder and the saved login entry;
- download file names;
- the `mfy_` token prefix;
- crate names;
- the MCP key;
- the vault header `MONIFY01`;
- icon file names.

Renaming them would log people out and break saved data.

## Branches

- `main`: everything, after the merge on 7 December 2026.
- `feature/native-login-zoom`: the work branch, now in `main`.
- `feature/price-checks-and-reports`, `model-export`, `origin/build/android-rust-monify-20261201`: their work is already in `main`. The only differences are later renames and newer versions of the same files.

## Hosting

The live site is on Antideploy at https://monify.antideploy.app. It runs the Dockerfile with Postgres. [LAUNCH-PLAN.md](LAUNCH-PLAN.md) section 7 suggests moving to Render later.

## Still open

- **Legal:** SEBI's 2024 notice says public paper trading on listed prices breaks the law. A lawyer should check KellyOS before a wide launch.
- **Native apps:** they work with a server on the same PC only. Next steps:
  - sign-in that works safely over the internet (HTTPS, chosen server);
  - a signed Windows installer;
  - a release-signed APK;
  - testing on a real phone.
- **Web, still to build:**
  - a consent step at sign-up, with `/terms` and `/privacy` pages;
  - email verification and "forgot password";
  - an enforced Content-Security-Policy;
  - orders from the Desk command line;
  - make `charges.ts` use the newer exchange fee in `keep.ts`.
- **Native, still to build:** the "practice money added" note on first login exists on the web only.
- **Owner:** replace the Logo.dev secret key; choose the domain (`kellyos.com` and `kellyos.app` are taken; `kellyos.in` showed no DNS record).
