# active-memory handoff: Monify

**Handoff #1** · 2026-12-01 · Lineage: #1 (2026-12-01): Desk, test apps, native Windows app, "Printed money" landing page, login and app redesign, company logos, a logic and effectiveness test, and fixes for all 8 problems it found

## 0. Instructions for Claude (read first)

You are continuing work from a previous chat. That chat is gone; this file is the complete context and the source of truth.

1. Read this whole file before replying.
2. Follow sections 3 (Style), 4 (Hard rules) and 5 (Corrections) in every reply, for the rest of this chat. They override your defaults.
3. Use the values in section 8 exactly. Never round, re-estimate, or "correct" them.
4. Do not suggest anything listed in section 7 (Changed / rejected) again unless the user brings it up.
5. Code word: None active. If the user types /amcodeword, start every reply with the phrase they choose (default "Yes Boss!").
6. Your first reply: at most 5 lines covering the goal, the current state, and the next step (section 11). Mention any files from section 13 that were not attached. Ask the questions in section 12 if there are any. End with "Ready to continue with <next step>?" Then wait for the user's go.

## 1. Mission
- **Goal:** build Monify, a paper-trading and quant research website with native apps. It should feel like a professional trading desk but be easy for retail investors.
- **Done looks like:** a launch-ready app that is fast, looks professional and not AI-made, works well on phones, and has correct trading logic.
- **Why it matters / context:** Claude and ChatGPT/Codex both edit this folder. This report is for whoever works on it next. Everything uses virtual money.
- **ChatGPT/Codex:** the instructions in section 0 apply to you too. Detailed instructions are in `chatgpt.md`, and the task list is in `FEATURE_PLAN.md`. If they differ from this report, use the newest user instruction. Check the code before relying on older notes.

## 2. About the user (as relevant to this work)
- Owns the project and makes the product and design decisions.
- Previews the app locally, sometimes in a very narrow pane (283x718 once).
- Often uses short messages, voice dictation or capital letters. Look for the meaning, not perfect spelling.
- Uses Claude and ChatGPT/Codex on the same files at the same time.

## 3. Style & communication
- **Language:** simple English.
- **Tone:** friendly, direct and honest. Say what failed or was not checked.
- **Reply length:** give the result first, then only useful detail.
- **Formatting:** short sections, lists and tables. Link to files. Do not use jargon without explaining it.
- **Working style:** act on clear requests. Keep test runs short (about 45-60 seconds each), because the user stopped long runs three times. Look at the real screens, including phone sizes, before saying they work.
- **Avoid:** generic AI-looking design, long silent test runs, and claims that were not checked.

## 4. Hard rules (word for word)

**The user's words, with their spelling kept**
1. "Amaze me by doing the upgrades as if a quant trader is doing on Bloomberg."
2. "i told u to build windows version on rust ig and similar with fastest lanagueges for each platform" (native apps, not web views)
3. "JUST CHNAGE THE COLOR SCHEME IT IS LOOKING AI GENERATED" (about navy, pale blue and amber)
4. "instead of plain brown in normal parts can we give it a vintage rupee 500 - dollars vibe color like bank note type color only yeh plain dark brown part in light maybe 500 rupee color type and dollars in night one"
5. "for not a successful login give animations and say nmoney's waiting for u try again bro" (the app spells it "Money’s waiting for you. Try again, bro.")
6. "give more animations in this part like 5-10 s long succesful login after movie would be better and smooth contrast or color change of signup and login"
7. "now the inside app redesign only UI"
8. "each stock should load company logo too"
9. "Yes, use Logo.dev"
10. "TELL ALL THE SKILLS AND REPO LINKS U USED" and "TEST THE EFFECTIVENESS AND LOGIC ONCE"

**Project and safety rules.** These come from system or project rules, user approvals, site terms and earlier safeguards. They are not user quotes.

11. Keep the GitHub repo private. Do not deploy `main`. Commit, push, publish or deploy only when the user asks.
12. Never print, share or commit a real key, password, OTP or token. **Do not put real keys in `.env.example`, because Git tracks it.** Do not open `.env`, `.env.logos` or `C:\Users\begin\.opennote-signing`.
13. Ask before downloading or installing anything. State its name, source and size. Earlier Rust approvals covered only the listed Rust files.
14. No real trades, gambling, crypto transfers or personal investment advice. Do not make a Sepolia transaction. MCP must never save strategy scripts.
15. Keep NSE data off. Without written permission, do not store it. Do not use its raw prices in models, train AI on it, or call `force_gc`.
16. Never copy a real banknote, portrait, emblem or serial number. Never suggest that practice leads to profit. Use no colour gradients or glow.
17. Never open one PGlite folder from two servers. Use `review-api` (8798) and `review-web` (5198), not `pglite-preview`. Port 8793 uses the real database. Do not rebuild `dist` while a server uses it. Use a separate build folder.
18. Keep the other AI's changes. Do not use `git reset`, `git checkout` or bulk replacements to undo uncommitted work. Do not change `sway-video` or `ronaldo-tribute`.
19. Follow each logo service's rules. Never fetch Logo.dev's normal `img.logo.dev` images with a `pk_` key on the server. Do not bulk-download logos. Check every new logo. Use no SVG logos.

## 5. Corrections log
| # | Claude did | The user wanted |
|---|---|---|
| 1 | Did not first check how OpenNote offered its apps | Look at the live OpenNote site and add downloadable apps, MCP and plugin cards to the landing page |
| 2 | Made a Windows app that was a web view | A truly native Windows app in Rust, and a fast language on each platform |
| 3 | Put the main scroll motion only on desktop | Motion that also works in narrow windows |
| 4 | Used navy, pale blue and amber | Money colours that do not look AI-generated |
| 5 | Used plain brown in normal areas | Rs 500 stone in light theme and dollar green at night. This was only for normal areas, so the brown 3D stop stays |
| 6 | Made a short success scene after login | A 5-10 second movie and smoother colour changes between login and sign-up |
| 7 | Ran long browser tests | Stopped three times. Keep test runs short |
| 8 | Had not tested the trading logic this way | Test the effectiveness and logic once. See section 8 |

The user says they asked for item 8 before. No earlier request was found in this chat or in the main logs of this project's other sessions. It may have been in another app or chat, or in an agent's log. The test is now done.

## 6. Decisions
| Decision | Why |
|---|---|
| "Printed money" design across the landing, login, sign-up and app screens | The user wanted a money-based design that did not look AI-made |
| Rozha One for headings, Hind for words, IBM Plex Sans Condensed for app numbers | Hind's digits have different widths, so prices would move as they change |
| Calmer motion inside the app | Trading screens need to be quick to read |
| The server fetches logos | Browsers never contact the logo sites |
| Order: LogoAPI.sh, then 77 checked Wikimedia links, then the Logo.dev API | Use the free sources first. The user chose Logo.dev |
| Fetch a price for every holding and open order, 40 at a time | Accounts with more than 40 stocks had old prices and unfilled orders. The public quote route is still limited to 40 |
| A private GitHub repo | The user's choice |

## 7. Changed / rejected
- Navy, pale blue and amber → banknote colours (looked AI-generated)
- Plain brown normal areas → Rs 500 stone and dollar green (user's request). **The brown 3D stop stays**
- Web-view Windows app → native Rust app (user's request). The web-view test builds still exist
- Nine links in the app's top bar → side menu on computers and tabs on phones
- Navy and amber Desk → stone or dollar green, with lime focus
- Plan to pass on Logo.dev's normal image links → Logo.dev API with a server secret key (the first plan broke its fair-use rules)
- ❌ Real keys in `.env.example` (Git tracks it). The user asked for this, but a safety check blocked it. **Nothing was saved**
- ❌ Telegram as trade storage, or trades on a public blockchain (advised against in `FEATURE_PLAN.md`; see section 12)
- ❌ `skills.sh` results from `wondelai/skills` and `mattpocock/skills`. They were only seen in search results, not read or installed

## 8. Data & facts (exact)

### Project
- Repo: https://github.com/Archemasachika7/monify (private)
- Folder: `C:\Users\begin\market-edge-app`
- Branches: on 2026-12-02 the work was committed as `c44a342` on `feature/price-checks-and-reports`, and `main` was moved forward to the same commit on this PC. Nothing combined differently: `main` had no commits of its own. **Neither branch has been pushed to GitHub**, because a push could start a deployment. `Launch-Monify-Branches.cmd` was not committed. Its author is unknown, and it runs a script from a folder that Git ignores
- Local app: http://127.0.0.1:5198/app
- Stack: React 19, Vite, Tailwind 4, Hono, TypeScript, PGlite or Postgres, and Rust
- Starting practice money: Rs 10,00,000 and $10,000

### Code checks on 2026-12-01
| Check | Result |
|---|---|
| Automated web tests | 87 of 87 passed |
| Types | Passed |
| Lint (`npx eslint src server tests`) | 0 errors, 5 warnings |
| Separate web build | Passed |
| Rust tests (`cargo test --offline --locked --profile quick` in `native`) | 14 of 14 passed: 7 for the Windows app and 7 for the engine. On this PC, remove `C:MinGWin` from `PATH` first, because its old `dlltool` cannot build Windows libraries |

### Money logic: `tests/trading.test.ts` (10 tests, all pass)
- 300 random trade attempts matched separate calculations of cash, average cost, realised profit and total profit. Trades that should be refused were refused.
- Also passed: charges, limit orders, reserved cash, cancelling, orders waiting for the market, rejected orders, orders placed at the same time, invalid amounts and resetting the account.
- These tests compare `charges()` with its own formula. **They do not prove that today's tax and fee rates are correct.** Check the current India and US rates with official sources.
- **Fixed:** `quotes()` used only the first 40 symbols. In a 45-stock test, the last 5 had old prices. The code also skipped their open orders. Both parts of the test now pass.
- **"Today" is tested too:** shares bought, kept, added to and sold; fees; before the market opens; and different dates in India and New York.

### Research logic: one-time check with made-up data (first run: 15 passed, 7 problems found; all 7 are now fixed)
| Area | Result |
|---|---|
| Walk-forward: trend, momentum and breakout | Changing later prices did not change earlier results (0 of 20 tests for each rule type) |
| Walk-forward on random prices, 150 runs for each type | No false profit. Average results before the 100-day fix: -3.00%, -3.07% and -1.38%. After it: -2.87%, -3.32% and -1.65% |
| Walk-forward costs and buy-and-hold | Passed |
| Python replay | Trades at the next open, skips impossible orders, and cash adds up |
| Order-book replay | 18 of 18 cases passed |
| IPO estimator | Inputs move it the right way and its factors now always add up, even at its limits. **It is a simple rule that has not been compared with real listings** |
| Gym answer checking | Passed. Not every exercise was checked |
| `quant.ts` | Its existing automated tests passed. No new check was done |

### Problems found and fixed
`tests/strategy.test.ts` (9 tests) and `tests/trading.test.ts` cover problems 1-7. The browser check covers problem 8.

| # | Problem | Before | Fix |
|---|---|---|---|
| 1 | Script templates kept buying while an order waited | 5 buys in 5 checks | 1 buy, and the other 4 were blocked. A script cannot place a new order for a stock while **any** order for it is waiting, including one placed by hand. Scripts can read `ctx.waiting` |
| 2 | Backtests and live runs used different prices | Daily bars, or 5-minute bars plus live prices | Both use the chosen daily or 15-minute bars and only use finished bars. The rules are in `src/lib/strategy.ts` |
| 3 | "Today" counted changes from before a stock was bought | Real gain $0, shown +$100 | Shows $0. See `changeToday()` in `server/trading.ts`. The native Windows app reads the same API value, but was not checked |
| 4 | Script backtests traded at the same close that gave the signal | 12,395 of 12,395 trades | They trade at the next open. Orders without enough cash or shares are skipped. Orders from the last bar are shown, not traded. Buy and hold starts at the same time and includes the buy cost |
| 5 | Live checks could overlap and repeat an order | `setInterval` and shared replies | Each check finishes before the next one starts. Replies have IDs. If the result of an order is unknown, it is sent once more with the same `clientId`. If the result is still unknown, the run stops and asks the user to check Orders |
| 6 | The 100-day momentum rule looked one bar too far back | It read `closes[-1]` | `WARMUP` is 101, so a test needs 247 sessions. **The Rust engine does not have this rule.** An earlier version of this report was wrong about that |
| 7 | IPO factors did not match the estimate at its limits | Factors 758%, estimate 150% | A "Limit" factor now makes them match |
| 8 | The Analysis page had two main headings | 2 `h1` elements | One `h1` |

**Script behaviour to know:**
- Live runs first use past bars to set up `ctx.state`. They place no orders during setup. **Pressing Run live never trades straight away.** The run waits for the next finished bar.
- Daily runs need the tab to stay open until a trading day ends. In 15-minute runs, a decision can be up to 20 minutes late because prices can be late.
- After a break, such as the computer sleeping, only the newest bar can place an order.
- Each order can have up to 10,000 shares. Each bar can have up to 5 orders. Live runs stop after 25 orders, but backtests do not have this limit.
- Results still differ: backtests use estimated costs and the next opening price. Live orders use server charges and the first price after the decision. `marketOpen` is always true in backtests.

**Browser check with fake prices and order replies:** the first signal made one order. Its reply was lost, so it was sent again with the same ID. The next signal was blocked while the order waited. At most one price check ran at a time. No order reached the server. All 3 templates also ran with RELIANCE's real prices in both bar modes, and starting and stopping a live run placed no order. **A live run has not been left open until a real new bar arrives.**

After the 100-day fix, the one-time check wrongly said that walk-forward used later prices. It still expected results to start at bar 226 instead of 227. After that was corrected, 0 of 20 tests changed for each rule type. `tests/strategy.test.ts` now checks this too.

Other limits found by reading the code:
- Open orders are checked only when the account is used or the scheduled job runs. A price can reach a limit and move away between checks.
- If a price is missing, `portfolio()` uses the average cost without saying so.
- If a price is missing, a waiting market buy may reserve no cash. The order still checks cash before it fills.

### How well logos work
**Free sources only (Logo.dev off):**

| Sample | Found | Missing |
|---|---|---|
| 30 well-known Indian stocks | 18 (60%) | KOTAKBANK, BAJFINANCE, TITAN, ASIANPAINT, WIPRO, POWERGRID, COALINDIA, NESTLEIND, YESBANK, IRCTC, DMART, ZYDUSLIFE |
| 15 well-known US stocks | 14 (93%) | BRK-B |

**Logo.dev with a real key, 2026-12-01.** These symbols had no logo from the free sources:

| Symbol | Result |
|---|---|
| YESBANK.NS, TITAN.NS, WIPRO.NS | Logo found |
| ASIANPAINT.NS | Not ready at first, then found on a later try |
| M&M.NS | Found: a red "M". **Confirmed on 2026-12-01:** it matches the site icon on https://www.mahindra.com/ |
| BRK-B | Found: white "BH" on blue. **Not confirmed, so Monify shows initials.** https://www.berkshirehathaway.com/ had no logo or site icon. It also did not match BHHC (https://www.bhhc.com/) or BHSI (https://www.bhspecialty.com/). Other related companies were not compared |
| KOTAKBANK.NS | No logo |
| 500325.BO | Not a useful test. The price source does not know this code, so Monify stopped before using a credit. RELIANCE.BO has a price, but its Logo.dev result was not tested |

- Logo.dev returned **6 of 7** logos for symbols that have a price. **Monify shows 5 of them**, because the BRK-B logo is hidden. This is a small sample of missing logos, not its total coverage. The other missing Indian stocks above have not been tried.
- First loads took about 1.4 to 6.5 seconds. Saved logos took about 20 to 30 ms. Without Logo.dev, typical first loads were 256 ms (India) and 171 ms (US). These times are from this PC.
- The server logged no Logo.dev errors. The credit balance was not checked.
- Logo.dev facts from its site on 2026-12-01: 2 credits per logo, and $5 (500 credits) a month on the free plan. Monify stops at 240 saved lookups in 30 days. It keeps found logos for 90 days and missing results for 30.

### How well the screens work
- All 14 main app screens were checked at 375x812 in both themes. The page itself did not scroll sideways. The check found no unnamed controls, repeated ids or real text contrast problems. Its two warnings (`India ₹` and `1D`) were false: it missed the selected tab's background.
- The only page error was the expected 503 from `/api/nse/overview`, because NSE is off.
- Real Tab keys reached all 11 side menu links in order, then search and the account menu. Focus could be seen at each stop checked.
- The dashboard was also checked at 1440, 1280, 1024 and 283 px.
- **Not checked:** Safari, Firefox, real phones, a screen reader, every Gym exercise, every Terminal tab, the final landing page at every size, the new login pages at night, the success movie with reduced motion, or the 429 login message.
- These checks do not measure whether people find the app useful. That needs user testing.

### Skills used
These are the skills recorded in this chat's log. "Source not recorded" means that the installed files did not give a repo link, so none was guessed.

| Skill | Used for | Source |
|---|---|---|
| `superpowers:brainstorming` | Early product planning | https://github.com/obra/superpowers |
| `frontend-design:frontend-design` | Early screen design | Source not recorded |
| `dataviz` | Charts | Built into Claude Code |
| `claude-api` | AI features | Built into Claude Code |
| `tauri-v2` | Desktop app research and builds | https://github.com/nodnarbnitram/claude-code-extensions |
| `find-skills` | Finding skills | https://github.com/vercel-labs/skills |
| `ui-ux-pro-max:design`, `ui-ux-pro-max:ui-ux-pro-max` | Design and UX | Source not recorded |
| `motion-design` | Motion design | https://github.com/LottieFiles/motion-design-skill |
| `motion` | Motion for React | https://github.com/motiondivision/ai-kit (named by the Motion MCP server) |
| `emil-design-eng` | Interface motion and details | https://github.com/emilkowalski/skills |
| `impeccable:impeccable` | Design quality | https://github.com/pbakaus/impeccable |
| `remotion:remotion-best-practices` | The landing film | https://github.com/remotion-dev/claude-code-plugin |
| `brag:brag` | Film planning | https://github.com/latent-spaces/brag |
| `lemo-opuscar` | Film story and treatment | https://github.com/lemomo-ai/lemo-opuscar |
| `ecc:taste` | Choosing one clear style. Its neon look was not used | https://github.com/affaan-m/ECC |
| `active-memory:amcheckpoint`, `active-memory:amhandoff` | Checkpoints and this report | https://github.com/Klopyy/active-memory |

- Skill files also read, but not run as skills: `animation-performance` and `choreograph` (source not recorded), plus Impeccable's `new-work`, `overdrive`, `craft-floor` and `operate` guides.
- All 20 skills in https://github.com/emilkowalski/skills were already installed and matched that repo. Nothing was downloaded.
- The user also named `/learn-taste`. The log does not show it being run. Any taste rules need the user's approval before they are saved.
- `web-fetch` agents read web pages. One general agent used Haiku for the colour research the user asked for.
- MCP servers used: 21st, Motion, and both NSE servers (early tests only; NSE is now off). The Claude browser and terminal tools were also used.

### Other repos and web sources
| Source | Use |
|---|---|
| https://github.com/logoapi/logo-api and https://logoapi.sh/terms | First logo source. The service allows showing and caching its logos, but not bulk copying |
| https://logoapi.sh/docs/logo-by-stock-ticker | Stock logo links |
| https://www.wikidata.org and https://commons.wikimedia.org | Public-domain or CC0 logo links for Indian companies |
| https://www.logo.dev/docs/platform/fair-use | Bans passing on its normal images |
| https://www.logo.dev/docs/platform/self-hosting | Allows storing images from its API |
| https://www.logo.dev/docs/platform/attribution | Credit link rules |
| https://www.logo.dev/docs/platform/credits and https://www.logo.dev/pricing | Costs |
| https://www.logo.dev/docs/logo-images/ticker | `.NS` and `.BO` symbols |
| https://docs.brandfetch.com/use-cases/stock-ticker-logos and https://docs.logokit.com/api-reference/stock-logo-API | Compared, but not used |
| https://docs.alpaca.markets/reference/stockbars | US price data |
| https://www.sebi.gov.in/sebi_data/attachdocs/nov-2024/1730717924773.pdf | SEBI research |
| https://www.sebi.gov.in/legal/circulars/may-2026/norms-for-sharing-and-usage-of-price-data-for-educational-purposes_101293.html | SEBI rules on price data |
| https://github.com/wondelai/skills and https://github.com/mattpocock/skills | Seen in search results only |

`chatgpt.md` and `FEATURE_PLAN.md` have more links for native apps, login, legal and storage research. There were 38 recorded web searches. Pages that only appeared in search results are not all listed here.

### Skills to load for the next jobs
Use only skills that are already installed. Ask before installing any others.

| Job | Skills |
|---|---|
| Check live scripts, missing prices and older orders | `superpowers:systematic-debugging`, `superpowers:test-driven-development`, `backtesting-frameworks` |
| Check charges and order rules | `order-lifecycle`, `source-driven-development` |
| Review the Vault and key handling | `security-and-hardening`, `find-security-vulnerabilities-in-code` |
| Check screens and accessibility | `impeccable:impeccable`, `web-design-guidelines`, `browser-testing-with-devtools` |
| Finish any task | `superpowers:verification-before-completion` |

ChatGPT: if a skill is missing, look in `C:\Users\begin\.agents\skills\<skill-name>\SKILL.md`. If it is not there, follow `chatgpt.md` and say that the skill was unavailable.

## 9. People, terms & names
- **People:** the user owns Monify and makes the decisions. Claude and ChatGPT/Codex both edit the project.
- **Terms & nicknames:**
  - "Printed money": the current design
  - "Practice note": the main dashboard card. It is an original drawing
  - AMO: an order that waits until the market opens
- **Names in use:**
  - App: Monify. Folder: `market-edge-app`
  - Review servers: `review-api` and `review-web`
  - Shared styles: `.main-action`, `.page-title`, `.section-title`, `.num`, `.account-note` and `.app-side`
  - Logos: `SymbolAvatar`, `GET /api/logo/:symbol`, `server/logos.ts`, `server/nseLogos.ts`, `server/logoDev.ts` and the `company_logos` table
  - Settings: `LOGO_DEV_SECRET_KEY`. Monify does not use a publishable key

## 10. Work state
| Item | Status | Version / location | Notes |
|---|---|---|---|
| Desk, test apps, MCP, plugin and native Windows app | Earlier work committed | `d026539` | There are newer uncommitted native changes by another AI. They were not checked here |
| 3D landing page and film | Built, not committed | `LandingJourney.tsx`, `marketWorld.ts`, `FilmTravel.tsx`, `public/film` | Some final checks are left |
| Login, sign-up and success movie | Built, not committed | `Auth.tsx`, `src/components/auth/` | See "Not checked" |
| Signed-in app redesign | Built, not committed | `AppShell.tsx`, `Home.tsx`, `index.css`, `workspace.css`, `desk.css` | PNG icons and native apps still use the old colours |
| Free logo sources | Built and tested, not committed | `server/logos.ts`, `server/nseLogos.ts` | 77 Indian links. File names were checked, but not every picture |
| Logo.dev | Built and **tested with a real key** on the local review server, not committed | `server/logoDev.ts`, `tests/logoDev.test.ts` | `.env.logos` was 171 bytes when empty and is now 196. Claude has not read its new contents. The key must be replaced before launch. 5 tests with fake replies also pass. The landing footer already has the credit link |
| Money logic and tests | Fixed, 10 tests pass, not committed | `server/trading.ts`, `server/market.ts`, `tests/trading.test.ts` | The 40-stock and "today" bugs are fixed |
| Script rules and other logic | Fixed, 9 tests pass, not committed | `strategy.ts`, `strategyWorker.ts`, `Scripts.tsx`, `walkForward.ts`, `gmp.ts`, `tests/strategy.test.ts` | Run a live script until a real new bar arrives |
| Personal vault | Built by another AI, not reviewed here | `server/vault.ts`, `src/lib/vault.ts`, `src/pages/app/Vault.tsx` | Its tests pass. The Sepolia choice is open |
| Launch | Not started | `FEATURE_PLAN.md` | Needs legal and data checks, signing, and a database backup |

**Logo.dev key. Only the owner should do steps 1-3:**
1. The keys sent on 2026-12-01 are in the chat history on this PC. **Before launch, make a new secret key in the [Logo.dev dashboard](https://www.logo.dev/dashboard/api-keys) and turn off the old one.** The owner plans to change it after deployment, but sooner is safer. Monify does not need the publishable key.
2. For local use, put the new `sk_` key in `.env.logos`. For deployment, use the host's private settings. Do not put it in `.env.example`, another project file or chat.
3. Leave Pay-as-you-go off unless the owner wants extra charges. If Monify is commercial and uses the free plan, submit the public page with the credit link in the Logo.dev dashboard.
4. An AI may check the file's size, but must not open or print it. A safety check twice stopped Claude from writing a real key to a file. Claude did not get around it. After that, the file grew from 171 to 196 bytes.
5. After changing the key, restart only `review-api`. Found logos and missing results are saved, so testing the same symbols again will not check the new key. Use a stock that has not been tried, such as BAJFINANCE.NS. This costs up to 2 credits.

## 11. Next steps
1. **Done on 2026-12-01:** M&M was confirmed. BRK-A and BRK-B are hidden, including the `BRK.A` and `BRK.B` spellings, by `UNCONFIRMED` in `server/logos.ts`. A test checks that neither new lookups nor saved copies are used. Browsers keep logos for 7 days, so raise `?v=` in `Spark.tsx` whenever a logo is hidden or replaced. Remove a symbol from the list only after its logo is confirmed with an official source.
2. **Next action:** run a script with 15-minute bars in the local review app while the market is open, until a real new bar arrives. Check its decision, order and log against a backtest. Use practice money only.
3. Check current India and US charges with official sources. Update `server/trading.ts`, `OrderPad.tsx` and the tests together.
4. Show when a price is missing, instead of using the average cost without saying so. Also reserve cash for waiting market buys if a price is missing. Add tests for both.
5. `GET /api/orders` returns only the latest 300 orders. Make sure older open orders are included, because scripts use this list to find waiting orders. Add a test.
6. Have the owner replace the Logo.dev key before launch (steps above).
7. Finish the checks listed under "Not checked", review the Vault, then continue with `FEATURE_PLAN.md`.

For each task, keep the other AI's work, run types, lint, all tests and a separate build, then update this report. **Before any commit:**
- Make sure that no real keys are included.
- Review the full diff.
- Get the user's request to commit.

Claude's commits must end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Claude's pull request descriptions must end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. ChatGPT must not use Claude's credit lines.

## 12. Open questions ⚠️
- Should the Vault keep its option to save to the public Sepolia test network? Choices: **remove it and keep the encrypted vault (Claude's suggestion)**, or keep it. Public records cannot be erased. Do not change it before the user answers.
- Should the website and database use one host, or separate hosts? See `FEATURE_PLAN.md`.
- What do the legal and data-licence experts say? Ask about SEBI rules, market data and company trademarks before a public launch.

## 13. Re-attach checklist
- [ ] If the new chat can open `C:\Users\begin\market-edge-app`: nothing to attach.
- [ ] If it cannot open the folder, attach `handoff-monify.md`, `chatgpt.md` and `FEATURE_PLAN.md`: this report, the detailed instructions and the task list. Also attach the source files for the chosen task.
- [ ] **Never attach** `.env`, `.env.logos`, signing files, database folders or chat logs.

---
<sub>Audit: 13/13 sections · 19 rules · 8 corrections · 97 data points · secrets removed: yes · generated by active-memory</sub>
