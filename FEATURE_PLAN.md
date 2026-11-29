# Monify feature plan

**Status:** paused for an owner decision. Updated 29 November 2026.
**Start here:** "Decision needed". Do not start steps 1 to 7 until a product direction is chosen, except for the work listed under "Built at the owner's request".

This plan covers AI reports, a terminal app, SSH access, and Windows and mobile apps. Claude and ChatGPT both work in this folder, so read this file before starting a step and update the checklist when you finish one.

The short roadmap in section 6 of `prompt.md` still covers broader ideas, such as crypto, a real broker connection and IPO data. For the AI assistant, follow this file.

## Rules for every step

1. **The app does the maths and AI explains it.** AI never calculates the numbers in a report.
2. **No buy, sell or hold calls, price targets or trade sizes** unless SEBI's rules have been checked and the owner decides to change this.
3. **Never feed raw NSE prices into the models.** They are not adjusted for splits and bonuses.
4. **Never use NSE data to train AI, and never call NSE's `force_gc` tool.**
5. **Keep NSE data off in Monify** unless NSE gives written permission. Never save NSE data unless that permission covers storage. Do not turn on `NSE_MCP` to test or demo the app.
6. **Never save or log a user's API key on the server, or build the owner's key into an app.**
7. **Never open one PGlite folder from two servers.** Use the `desk-api` and `desk-web` launch settings for testing.
8. **Do not rebuild `dist` while a server is using it.** Stop the server first.

## Decision needed

This is not legal advice. Ask an Indian securities lawyer before the next public deployment, and ask whether the current public site should stay up.

What the original sources say:

- **SEBI press release PR 27/2024, 4 November 2024:** offering virtual trading or paper trading to the public, based on listed companies' stock price data, violates the Securities Contracts (Regulation) Act, 1956 and the SEBI Act, 1992. The release gives no exception for free apps. Changing the data provider may not fix this.
- **NSE Terms of Use, updated 29 October 2025:** its data must not be used for virtual trading or simulation. Storing, displaying or sharing it needs prior written permission, and automated collection is barred. The MCP page offers automated access, but says MCP data is also subject to these terms. Ask NSE in writing how the two fit together.

Still to confirm:

- **SEBI circular, 8 May 2026** (HO/47/17/12(11)2025-MRD-POD3/I/11107/2026) covers price data for education. A secondary source says it sets a 30-day delay. The circular's text has not been read. Do not assume that delayed data makes paper trading allowed.
- The licence terms for Yahoo Finance, Angel One and Alpaca have not been checked. SEBI also restricts intermediaries from sharing real-time price data.
- Whether US-stock paper trading offered to people in India raises the same problem.

Choose a direction, with legal advice:

1. **Research and education app (recommended to explore first).** Remove public paper trading. Use data licensed for the purpose, with any delay the rules require. This may still need permission or registration.
2. **Practice with made-up stocks.** Keep the trading game, but use invented companies and generated prices that are not based on real listed stocks. Have this checked too.
3. **Keep paper trading with real stocks.** Do this only if a lawyer confirms it is allowed and all required permissions are in place.

- [ ] Get legal advice on the public site and decide whether to pause paper trading.
- [ ] Choose a direction.
- [ ] Get written permission or a licence for every data source used.
- [ ] Rewrite steps 1 to 7 for that direction.

Using NSE's MCP servers directly in Claude to ask informational questions is separate from using their data in Monify. NSE's terms still apply.

## Built at the owner's request

These features work locally and are not deployed. They do not settle the legal questions above.

- [x] MCP server with up to 12 tools. It is off by default (`MONIFY_MCP`) and has no real-money tools.
- [x] API tokens that are stored as hashes, expire, have limited permissions and can be revoked.
- [x] A request ID on demo orders, so retries do not place the same order twice.
- [x] `monify.mjs`, a small command for the terminal and SSH. It uses Node.js, not the Rust version planned in step 3.
- [x] A Claude Code plugin in `plugins/monify`. It passes validation, but has not been tested in a live chat or published.
- [x] Landing page steps for installing the web app and connecting AI apps. Installer buttons appear only when the files exist.
- [x] Code and a private GitHub build for Windows and Android test apps. They open Monify on the owner's PC and must not be published. See [apps/README.md](apps/README.md).
- [x] Test both Windows versions. See [apps/README.md](apps/README.md).
- [x] A shared Rust engine and a native Windows test app without a web view. See [native/README.md](native/README.md).
- [ ] Add the missing tools to the native app. Then add HTTPS and a login that can be revoked for each device, so it can use servers on other computers.
- [ ] Put the native app on the landing page. It still offers the web-view installer.
- [ ] Test Android on a phone.
- [ ] Rename the Orders page's "Executed" tab. It also shows cancelled and rejected orders.
- [ ] Make the server accept connections only from this PC by default, and turn on network access only for deployment. The `monify` preview already does this with `MONIFY_HOST`.
- [ ] Build and sign public `.exe`, `.apk` and `.dmg` files. First, answer the legal questions and choose a server. This also needs signing keys, and a Mac for `.dmg` and iPhone apps. Unlike OpenNote, Monify needs its server for login and prices, so packaging only the web files would not work.
- [ ] Add OAuth sign-in for web chat apps that do not accept bearer tokens.

**Keep it safe:** MCP must not offer tools that save strategy scripts. Monify runs scripts on its own site, so a script saved with a stolen token could use the owner's login. Keep `MONIFY_MCP=off` on public servers until the legal questions are answered. Real-money trading is not planned. Users place real trades themselves with their broker.

## Build order

| Step | What to build | Done when |
|---|---|---|
| 0 | Git, one-off price comparison and safe defaults | Work is recoverable, placeholder days are removed and NSE is off. In-app NSE checks are not being built |
| 1 | Saved JSON reports | Reports can be reopened, compared and exported |
| 2 | Analyze button, then the Claude plugin | Numbers are checked, and tests confirm keys are not saved or logged |
| 3 | Rust core, device login and `monify` commands | Rust and TypeScript results match within set limits |
| 4 | Full-screen terminal Desk | It works locally and over normal SSH |
| 5 | Windows app | The installer and updates are signed, and speed is measured |
| 6 | Android, then iPhone | It works on real phones |
| 7 | Public SSH, if people want it | It passes a security review |

Steps 1 and 2 come first because every version of the app can use the same reports.

### Step 0: safety and data checks

- [x] Confirm nobody else is editing.
- [x] Set up local Git, and check the first commit for private files and keys. The code was later uploaded to the private repository `Archemasachika7/monify`. Do not deploy `main`, because it still turns NSE on by default. The restore point is commit `88c4d2a` on `main`.
- [x] Compare prices once with NSE: two years of open, high, low and close for 10 stocks and 2 ETFs, with the comparison adjusted for bonuses. The comparison file was then deleted.
- [x] Remove placeholder days from daily Yahoo prices.
- [x] Turn NSE off by default, and check the Desk with it off.
- [x] Show a failed or incomplete corporate-actions lookup as unavailable, not as "no actions".
- [ ] Not built: NSE price checks inside Monify. They would use NSE's data in a paper-trading app.
- [ ] Not tested: the live NSE feed during market hours, or a real NSE outage. Do not enable NSE for these tests without written permission.

Results:

- About 99% of the 23,704 compared values matched. The earlier match on 180 stock-days covered only recent closes for three stocks.
- **18 March 2025** was a real session that Yahoo replaced with placeholders for all 12. Removing them avoids a false 0% return, but the session is still missing, so the next return covers two sessions.
- **15 January 2026** was a holiday with placeholder prices. They are now removed.
- **1 February 2025** was a real session missing from NSE's stock history. It is kept. For Reliance, the next session's previous close confirms the app's price.
- **Still unresolved:** SBI differed on 27 days, including 18 March 2025, mostly in open, high or low. Other stocks had a few differences. These prices have not been changed, and Monify shows no warning.
- **Still unresolved:** Hindustan Unilever fell 5% on its demerger date, 5 December 2025. Neither source adjusted for the demerger, so return, volatility and risk figures covering that day may be distorted.

### Step 1: saved JSON reports

> On hold. The design below was written before the NSE terms check. It must not save or send NSE data without written permission that covers both.

Flow: licensed price data → Monify calculates → JSON is saved → the user clicks Analyze → AI explains → the app checks its numbers → the AI report is saved.

A shortened example (`…` stands for the rest of the data):

```json
{
  "schemaVersion": 1,
  "symbol": "RELIANCE.NS",
  "createdAt": "…",
  "sources": [{ "name": "Licensed provider", "asOf": "…", "splitAdjusted": true }],
  "metrics": { "vol20": 0.309, "var": { "breaches": 20, "expected": 12.3, "rejected": true } },
  "warnings": ["VaR model rejected"],
  "missing": []
}
```

- [ ] Give every metric a source, with its date, adjustments and licence.
- [ ] Never change a saved report. A refresh makes a new one.
- [ ] Keep reports private to each user, and let users export and delete them.
- [ ] Confirm that each licence allows storage and sending data to an AI provider.

### Step 2: AI analysis

AI is off by default. Before sending anything, show exactly what will be sent and the likely cost. Never send passwords or API keys as part of the report. Add holdings only if the user chooses to.

**Analyze button, with the user's own API key**

- [ ] Start with Claude (`claude-opus-5-5`) through the official SDK. Use one request with structured output. Add other providers later.
- [ ] Web: pass the key through the server for each request without saving or logging it. Desktop: keep it in Windows Credential Manager.
- [ ] Make AI name the JSON field behind each number, and flag any number that does not match. This catches wrong numbers, not bad reasoning.
- [ ] Treat all report text as data, so text inside it cannot give AI instructions.
- [ ] Save each AI report separately with its model, prompt version, token use and cost.
- [ ] Handle refusals, rate limits, bad keys and cut-off replies clearly.
- [ ] If the owner pays for other users, add sign-in, per-user limits and a total spending limit first.

Rough cost: about $0.07 for 8,000 input and 2,000 output tokens, at $4 and $20 per million tokens. The token counts are a guess, and the prices are from Anthropic's developer reference dated 3 November 2026. Check both before building.

Each report covers the evidence for and against, risks, possible scenarios, what would change the picture, and what to check next.

**Claude plugin**

- [ ] Build a read-only Monify MCP server and a skill, so Claude Code can read the user's own reports.
- [ ] This uses the limits on the user's Claude plan, with no separate API key. A Claude subscription does not include API credit for the Analyze button.

**SEBI notes, not yet checked against SEBI's own text**

- Buy, sell or hold calls and price targets on listed stocks can require registration. Free tips can count too.
- Using AI does not remove responsibility. Disclaimers, or users bringing their own keys, may not be enough.
- Avoiding these calls is safer, but does not guarantee that registration is not needed.

### Steps 3 and 4: Rust core and terminal

Planned commands:

```text
monify vol TCS
monify pair HDFCBANK ICICIBANK
monify report RELIANCE --json
monify analyze RELIANCE
monify
```

The last command opens the full-screen Desk in the terminal.

- [x] Install Rust. It uses the MSYS2 compiler already on this PC, so the native app does not need Microsoft's C++ Build Tools.
- [x] Build a shared Rust engine from the quant code in `src/lib/quant.ts` and its helpers. The website and server still use TypeScript.
- [x] Run the same test data through both versions. They match within the limits in [native/README.md](native/README.md).
- [ ] Add device login with access the user can revoke, because the app currently uses browser cookies. Make the server address configurable, because `src/lib/api.ts` uses `/api` on the same site.
- [ ] Build the terminal Desk with `ratatui`.

If `monify` is installed on a computer, it also works when the user connects to that computer over SSH. No special SSH server is needed.

### Steps 5 and 6: Windows and mobile

- [x] Choose the fastest suitable tools for each platform, as the owner asked. This replaces the Tauri plan. All native apps share the Rust engine:
  - Windows: Rust, with no web view
  - Android: Kotlin and Jetpack Compose
  - iPhone and Mac: Swift and SwiftUI
  - Web: React. Use WebAssembly for heavy calculations only if tests show it is faster.
- [x] Measure calculation speed, startup and memory. See [native/README.md](native/README.md). Rust does not make price downloads faster. Loading data while the window opens was the biggest startup improvement.
- [ ] Sign the Windows app, and add an installer and signed updates.
- [ ] Android: Java and `adb` are installed, but more Android tools may be needed.
- [ ] iPhone: building and signing needs a Mac (owned or cloud), plus an Apple developer account for the App Store.

### Step 7: public SSH (optional)

- [ ] Build it with `ratatui` and `russh`, on a host that accepts SSH connections. Normal Vercel Functions do not.
- [ ] Use SSH-key sign-in and usage limits. Users reach only Monify, never the server's command line.
- [ ] Complete a security review before opening it to the public.

## Progress

- [x] Desk, with 10 panels. Three need NSE data, which is off
- [x] MCP server, API tokens, terminal command, plugin and landing page setup steps. All 46 tests pass
- [x] `nse-bhavcopy` and `nse-cm-market` MCP servers installed for Claude Code
- [x] Step 0 safe fixes. The two unticked items above need permission
- [ ] **Owner decision, needed before step 1**
- [ ] Step 1
- [ ] Step 2
- [ ] Step 3: the engine is built. Device login and the Rust `monify` commands are not
- [ ] Step 4
- [ ] Step 5: a test app is built and measured. Signing, an installer and updates are not done
- [ ] Step 6
- [ ] Step 7

## Sources

- [SEBI PR 27/2024](https://www.sebi.gov.in/sebi_data/attachdocs/nov-2024/1730717924773.pdf)
- [SEBI price-data circular, May 2026](https://www.sebi.gov.in/legal/circulars/may-2026/norms-for-sharing-and-usage-of-price-data-for-educational-purposes_101293.html) (text not read)
- [NSE terms of use](https://www.nseindia.com/static/nse-terms-of-use)
- [NSE MCP setup and terms](https://www.nseindia.in/nse-mcp)
- SEBI, secondary sources: [2026 compliance rules](https://www.mondaq.com/india/securities/1759228/sebis-new-digital-compliance-rules-what-investment-advisers-must-know-in-2026), [AI stock tips](https://srwealth.co.in/archives/blog/ai-stock-tips-evaluate-2026), [research analyst rules](https://algotest.in/blog/research-analysts-demystified-what-your-finfluencer-needs-to-do-now-sebi/), [registration guide](https://pridecons.com/blogs/sebi-registered-research-analyst-guide)
- [Ratatui over SSH](https://www.github.com/ratatui-org/ratatui/discussions/643)
- [Tauri 2 mobile, release-candidate post](https://v2.tauri.app/blog/tauri-2-0-0-release-candidate/)
- [2026 Tauri review](https://www.mayhemcode.com/2026/07/build-mobile-and-desktop-apps-from-one.html)
