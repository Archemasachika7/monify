# Monify feature plan

**Status:** planned, not started. Saved 29 November 2026.
**Start here:** step 0.

This plan covers AI reports, a terminal app, SSH access, and Windows and mobile apps. Claude and ChatGPT both work in this folder, so read this file before starting a step and update the checklist when you finish one.

The short roadmap in section 6 of `prompt.md` still covers broader ideas, such as crypto, a real broker connection and IPO data. For the AI assistant, follow this file.

## Rules for every step

1. **The app does the maths and AI explains it.** AI never calculates the numbers in a report.
2. **No buy, sell or hold calls, price targets or trade sizes** unless SEBI's rules have been checked and the owner decides to change this.
3. **Never feed raw NSE prices into the models.** They are not adjusted for splits and bonuses.
4. **Never use NSE data to train AI, and never call NSE's `force_gc` tool.**
5. **Never save or log a user's API key on the server, or build the owner's key into an app.**
6. **Never open one PGlite folder from two servers.** Use the `desk-api` and `desk-web` launch settings for testing.
7. **Do not rebuild `dist` while a server is using it.** Stop the server first.

## Check before the next public deployment

Monify already has a public site, so these apply now, not only at a future launch. The Desk had not been deployed when this plan was saved.

- [ ] Read NSE's full terms on showing, storing and sharing its data, including on a free public site. Its MCP page says the data is for information only, with no commercial use. `NSE_MCP=off` turns the feed off.
- [ ] Check SEBI's own rules, or ask a securities lawyer, before releasing AI analysis. The notes below come from secondary sources.

## Build order

| Step | What to build | Done when |
|---|---|---|
| 0 | Git, plus NSE open, high and low checks | Work is recoverable and price mismatches are flagged |
| 1 | Saved JSON reports | Reports can be reopened, compared and exported |
| 2 | Analyze button, then the Claude plugin | Numbers are checked, and tests confirm keys are not saved or logged |
| 3 | Rust core, device login and `monify` commands | Rust and TypeScript results match within set limits |
| 4 | Full-screen terminal Desk | It works locally and over normal SSH |
| 5 | Windows app | The installer and updates are signed, and speed is measured |
| 6 | Android, then iPhone | It works on real phones |
| 7 | Public SSH, if people want it | It passes a security review |

Steps 1 and 2 come first because every version of the app can use the same reports.

### Step 0: safety and data checks

- [ ] Agree a time when neither Claude nor ChatGPT is editing.
- [ ] Set up Git. Before the first commit, check that `.env`, `.data`, `dist` and `node_modules` are ignored and that no keys are included.
- [ ] Compare open, high, low and close prices with NSE. Closes already matched on 180 stock-days: 60 each for Reliance, TCS and HDFC Bank. Open, high and low have not been checked.
- [ ] Allow for splits and bonuses when comparing. Show missing days as missing, not as matches.
- [ ] Set the mismatch limit, then show a warning on affected results.
- [ ] Test the NSE feed during market hours, and test the Desk while NSE is unavailable.

### Step 1: saved JSON reports

Flow: NSE and price data → Monify calculates → JSON is saved → the user clicks Analyze → AI explains → the app checks its numbers → the AI report is saved.

A shortened example (`…` stands for the rest of the data):

```json
{
  "schemaVersion": 1,
  "symbol": "RELIANCE.NS",
  "createdAt": "…",
  "sources": [{ "name": "NSE", "asOf": "…", "delay": "1-3 min", "splitAdjusted": false }],
  "metrics": { "vol20": 0.309, "var": { "breaches": 20, "expected": 12.3, "rejected": true } },
  "warnings": ["VaR model rejected"],
  "missing": []
}
```

- [ ] Give every metric a source. Adjusted price history and raw NSE quotes are separate sources.
- [ ] Never change a saved report. A refresh makes a new one.
- [ ] Keep reports private to each user, and let users export and delete them.
- [ ] Check NSE's storage terms before saving its data.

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

- [ ] Install Rust. It was not installed on this PC when this plan was saved. Tauri on Windows also needs Microsoft's C++ Build Tools, which have not been checked.
- [ ] Move the quant code in `src/lib/quant.ts` and its helpers to a shared Rust core. Keep the server in TypeScript for now.
- [ ] Run the same test data through both versions, and switch only when they match.
- [ ] Add device login with access the user can revoke, because the app currently uses browser cookies. Make the server address configurable, because `src/lib/api.ts` uses `/api` on the same site.
- [ ] Build the terminal Desk with `ratatui`.

If `monify` is installed on a computer, it also works when the user connects to that computer over SSH. No special SSH server is needed.

### Steps 5 and 6: Windows and mobile

- [ ] Use Tauri 2 with the current React screens and the shared Rust core.
- [ ] Measure startup, memory and large scans before moving more code to Rust. Rust will not make NSE's data faster, and Tauri still shows the app in a web view. Desk screen updates took 19–48 ms in foreground tests, not counting data loading.
- [ ] Android: Java and `adb` are installed, but more Android tools may be needed.
- [ ] iPhone: building and signing needs a Mac (owned or cloud), plus an Apple developer account for the App Store.

### Step 7: public SSH (optional)

- [ ] Build it with `ratatui` and `russh`, on a host that accepts SSH connections. Normal Vercel Functions do not.
- [ ] Use SSH-key sign-in and usage limits. Users reach only Monify, never the server's command line.
- [ ] Complete a security review before opening it to the public.

## Progress

- [x] Desk, with 10 panels and 27 passing tests
- [x] `nse-bhavcopy` and `nse-cm-market` MCP servers installed for Claude Code
- [ ] Step 0
- [ ] Step 1
- [ ] Step 2
- [ ] Step 3
- [ ] Step 4
- [ ] Step 5
- [ ] Step 6
- [ ] Step 7

## Sources

- [NSE MCP setup and terms](https://www.nseindia.in/nse-mcp)
- SEBI, secondary sources: [2026 compliance rules](https://www.mondaq.com/india/securities/1759228/sebis-new-digital-compliance-rules-what-investment-advisers-must-know-in-2026), [AI stock tips](https://srwealth.co.in/archives/blog/ai-stock-tips-evaluate-2026), [research analyst rules](https://algotest.in/blog/research-analysts-demystified-what-your-finfluencer-needs-to-do-now-sebi/), [registration guide](https://pridecons.com/blogs/sebi-registered-research-analyst-guide)
- [Ratatui over SSH](https://www.github.com/ratatui-org/ratatui/discussions/643)
- [Tauri 2 mobile, release-candidate post](https://v2.tauri.app/blog/tauri-2-0-0-release-candidate/)
- [2026 Tauri review](https://www.mayhemcode.com/2026/07/build-mobile-and-desktop-apps-from-one.html)
