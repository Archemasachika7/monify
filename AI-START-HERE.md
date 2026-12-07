# Start here: guide for any AI working on Monify

Read this first. It is short on purpose. For a one-page summary of the whole app, read `PROJECT.md`. For design ideas, read `arena.md`. For full history read `handoff-monify.md`, for ChatGPT/Codex details read `chatgpt.md`, and for the task list read `FEATURE_PLAN.md`. If notes disagree, the newest user instruction wins, then the code itself.

## Prompt to paste into a new AI chat

```text
You are continuing work on Monify, a paper-trading and quant research app in
C:\Users\begin\market-edge-app (private GitHub repo Archemasachika7/monify, branch main).
Claude and ChatGPT/Codex both edit this folder, sometimes at the same time.

Before doing anything:
1. Read AI-START-HERE.md, then handoff-monify.md. Skim chatgpt.md and FEATURE_PLAN.md.
2. Run `git status` and `git log --oneline -5`. Never overwrite or revert changes you did not make.
3. Tell me in 5 lines or fewer: what Monify is, the current state, and what you plan to do next.
Then wait for my go.

Rules: use simple English. Say what you did not test. Ask before committing, pushing,
deploying, installing or downloading anything. Never print, save or commit API keys.
Everything uses virtual money: never place real trades or move real money.

My task for you: <write the task here>
```

## What Monify is

- Paper-trading app with virtual money for Indian (NSE/BSE) and US stocks, plus strategy scripts, backtests and quant practice.
- **Web:** React 19, Vite, Tailwind 4. **Server:** Hono, with PGlite locally or Postgres.
- **Windows app:** native Rust with egui, in `native/desktop/`. It is not a web view.
- **Android:** two test apps. The new one (`native/android`) runs the same Rust/egui app as Windows natively, with no web view; build it with `native/android/build-apk.sh`. The older one is a Capacitor web view in `apps/android`.

## Commands

| Job | Command |
| --- | --- |
| Web dev server | `npm run dev` |
| API server | `npm run dev:server` |
| Tests (87 pass) | `npm test` |
| Types and build | `npm run build` |
| Lint (0 errors, 5 warnings expected) | `npm run lint` |
| Rust tests (14 pass) | `cd native && cargo test --offline --locked --profile quick` |

**Rust on this PC:** use the `x86_64-pc-windows-gnu` toolchain, and remove `C:\MinGW\bin` from `PATH` first, because its old `dlltool` breaks the build. In Git Bash:

```bash
export PATH="$HOME/.cargo/bin:$(echo "$PATH" | tr ':' '\n' | grep -viE '^/c/MinGW' | paste -sd:)"
```

## Design rules

- **Theme:** the "banknote" design. The Desk stays dark in both themes: stone in light mode and dollar green in dark mode.
- **Lime** (`#dfe650`) marks focus and the main action.
- **Green and red** mean only gains and losses.
- **Motion:** app animations last 150–250 ms. Long animations belong only on the landing and login pages.
- The owner rejected navy and amber as looking AI-made. Don't bring them back.
- **Windows app:** its colours live in `native/desktop/src/theme.rs` and must match the web Desk.

## Important code

- **Strategies:** `src/lib/strategy.ts` is the script engine shared by backtests and live runs.
  - It uses only finished bars.
  - Trades fill at the next bar's open.
  - A waiting order blocks repeat orders.
- **Trading:** `server/trading.ts` handles orders and the "Today" amount.
- **Logos:** `server/logos.ts`, `server/logoDev.ts` and `server/nseLogos.ts`.
  - The server serves logos at `GET /api/logo/:symbol`, behind login.
  - When a logo is hidden or replaced, increase `?v=` in `Spark.tsx`.

## Safety rules (don't break these)

- **Keys:** never print, commit or put real keys in `.env.example`. Don't open `.env` or `.env.logos`. The Logo.dev secret key must be replaced because it was posted in chat.
- **Money:** no real trades, no crypto transactions, and no real money. NSE live data stays off because its terms don't allow this use.
- **Permission:** ask before you commit, push, deploy, download or install anything. Keep the GitHub repo private.
- **Other people's files:** don't commit or run `Launch-Monify-Branches.cmd`, which belongs to someone else. `.hallmark/` is local only.
- **Database:** never open one PGlite data folder from two servers at once.
- **Windows tests:** keep test windows off-screen and use a temporary `APPDATA` folder. Never use the owner's mouse, keyboard or clipboard.
- **Commits:** Claude's commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Open work (as of 4 December 2026)

- **Native motion:** `native/MOTION_STORY.md` ("Paper, Ink, Promise") is built on Windows and Android: launch film, auth note, 3D wallet film, three promises and the interactive tour. Committed on `feature/native-login-zoom`. Not done from the plan: haptics, the logout film.
- **Native Android:** built and run on an emulator only, not on a real phone. Workspace tools are Windows-only.

- **Windows app:** check stone light mode, the loading candles and the fades, then run clippy and a release build.
- **Logo.dev:** the owner must replace the secret key.
- **Design:** the Hallmark design review findings were noted, and the owner chose not to fix them yet.
- **Vault:** the Sepolia question is still open.
- **Launch (7 December 2026):** read `LAUNCH-PLAN.md` first. It lists what only the owner can do (name, hosting, forecast keys, broker data permission, legal check). The app is now called **KellyOS** on every screen (renamed 7 December 2026). Internal names stay `monify`/`MONIFY_*` on purpose: settings, the Windows data folder, saved keys, download file names, the token prefix `mfy_` and crate names. The landing films were rendered again and are now `public/film/kellyos-*`, ending on the KellyOS logo. Still to build: the consent step at sign-up with `/terms` and `/privacy` pages; placing orders from the Desk command line; making `src/lib/charges.ts` (exchange fee 0.00297%) use the newer rates in `src/lib/keep.ts` (0.00307%); email verification and "forgot password"; switching the Content-Security-Policy from report-only to enforced.
- **Native reduced motion:** committed. Windows reads its "Animation effects" setting, Android reads "Remove animations", and `MONIFY_REDUCED_MOTION=1` forces it. Files: `native/desktop/src/platform.rs`, `app.rs`, `lib.rs`, `promises.rs` (new third-promise wording), `native/android/src/lib.rs`.

## How to finish a task

1. Run the tests that cover your change, and say which ones you ran.
2. Look at the result: a screenshot for the web, or an off-screen capture for the Windows app.
3. Tell the owner in simple English what changed, what passed and what you did not check.
4. Update this file's "Open work" list if it changed.
