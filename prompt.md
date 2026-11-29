# Prompt for ChatGPT: UI/UX upgrade ideas for Monify

> Paste everything below this line into ChatGPT.

---

You are a senior product designer and motion designer who has shipped trading apps (think Groww, Zerodha Kite, Robinhood) and award-level marketing sites. I am building **Monify** and want your best ideas for its next UI/UX upgrade. You can also generate images, so I want ready-to-use image prompts and visuals where they help. My coding assistant (Claude) builds the code but cannot generate images or videos, so that part is yours.

## 1. What Monify is

- **Live site:** https://monify.antideploy.app. The live version still has the *previous* landing page; everything in section 3 is built locally and not deployed yet.
- **What it does:** a free **paper-trading** app with live Indian (NSE/BSE) and US prices and virtual money: ₹10,00,000 + $10,000 demo balance.
- **Who it's for:** Indian beginners who want to learn trading without risk, and students preparing for **quant trading careers** (Jane Street, Hudson River Trading, Tower Research, Optiver).
- **Features:**
  - Market, limit and after-market orders with real Indian delivery charges
  - Holdings and P&L
  - JavaScript **strategy scripts** you can backtest and then run live
  - An **IPO GMP estimator**
  - A **Quant Gym** of interview-style drills
  - An **HFT research** page
- **Stack:** React 19 + Vite + Tailwind CSS 4, Motion 12 (Framer Motion's successor) for animation, Lenis for smooth scrolling, TradingView lightweight-charts, a Hono server with Postgres.

## 2. The animation reference: phenom.com

**Reference site:** https://www.phenom.com/. Please open it and scroll through it slowly.

Claude captured Phenom in a real browser and read its shipped JavaScript to see exactly how the motion works:
- GSAP + ScrollTrigger + Lenis smooth scrolling. Lenis settings: lerp 0.1, wheel multiplier 0.7, each wheel step capped at 40 px.
- **One pinned full-screen stage** driven by **one master timeline**, linear in scroll. Each scene change costs about one screen of scrolling, and the timeline **holds briefly at each scene** so it settles before the next begins.
- **Hero exit:** the copy slides up 100%, the product art flies off up and to the left, and background layers crossfade by opacity.
- **Step changes:** the old text slides up and fades, the new text rises from below, and the visuals crossfade with a power2.out ease.
- Arrow keys jump scene to scene, and hidden scenes are taken out of keyboard focus.
- Smaller touches: a 14 px / 2 s idle float, a nav that shrinks into a pill, and hover buttons where a 7 px square slides in.

## 3. What is already built (local)

**Landing page:**
- On desktop, one pinned Phenom-style journey: hero → "Two markets. ₹10 lakh of practice. Zero risk." (floating ₹/$ coins) → four features (Demo account, Live markets, Strategy scripts, IPO GMP estimator). It has scroll holds, crossfading backgrounds, a 01/04 step counter and keyboard stepping.
- Phones and reduced-motion users get a simpler stacked version.
- Below the journey: a live index ticker, How it works, a code sample, "Why practise first" stats (from SEBI studies), an FAQ and a call to action.

**App, after login:**
- Dashboard, Orders, Holdings, Scripts (code editor plus backtest), IPO, Gym, Analysis.
- A top bar with search, a live index strip, and on phones a bottom tab bar with 7 tabs.

**Quant Gym**, six drills:
1. **Market-making game:** quote a bid and ask on the sum of 3 hidden dice; an insider bot, a quant bot and a random bot trade against you. Teaches fair value, spread and adverse selection.
2. **Probability and EV puzzles:** 16 classic interview questions with worked solutions.
3. **Mental maths sprint:** 2 or 8 minutes, Optiver-test style.
4. **Calibration test:** give 90% confidence ranges for 10 facts.
5. **Kelly betting game:** bet sizing on a 60/40 coin, with a chart and 2,000 simulated players.
6. **Overfitting lab:** search 160 trading rules on a random market to see in-sample versus out-of-sample performance.

**HFT research page:** reports on what Jane Street, HRT, Tower and other firms have been doing recently, with every finding labelled Filed, Reported or Inferred and linked to its source. Reports are produced on demand by a research command.

## 4. Design rules you must respect

- **Flat design: no gradients, no glows.** Solid colour layers and crossfades only.
- **Green and red are only for profit and loss.** Never use them for decoration.
- Light and dark themes through tokens:
  - Light: bg #f5f6f8, panel #ffffff, ink #16191f, muted #6b7280, line #e4e7ec, accent #2563eb, up #059669, down #dc2626.
  - Dark: bg #0e1014, panel #161920, ink #eef0f3, accent #6b95ff, up #22c17a, down #f26b6f.
  - The landing hero uses navy #0b1530 → blue #14245a.
- **Fonts:** Inter for UI, Fraunces for display headings, VT323 (pixel) for some button labels, tabular numbers for prices.
- **Motion identity:** one signature curve, cubic-bezier(0.2, 0, 0, 1). Durations 150 ms, 280 ms and 500 ms. Entrances rise 12 px and fade in. Always respect reduced-motion settings.
- Mobile first: it must work at 375 px wide with no horizontal scroll.
- It is a learning tool. **No investment advice**, no "get rich" tone, and always clear that the money is virtual.

## 5. Skills and tools used to build it so far

These are the Claude Code skills and tools used on this project:
- **motion-design** and **motion**: the app's motion identity (curve, durations, entrance pattern)
- **anidoodle**: animated doodle and illustration work for the early landing page
- **reverse-engineer-anything (REA)**: captured phenom.com in a real browser, exported its scripts and read the GSAP timeline that drives its scroll animation
- **reanimate**: frame-capture tooling, used to try to check scroll animations
- **ui-ux-pro-max:brand** and **ecc:taste**: brand and visual-taste review
- **lemo-opuscar**: film and animation styles library
- **ui-consistency:finding-patterns**: matched the new Gym and Research pages to the existing app's patterns
- **find-skills**: discovering which skills to use
- **hft-research**: a custom command made for this project that researches HFT firms over a chosen window and publishes a cited report into the app
- Deployment on Antideploy. Built-in browser checks, plus headless Chrome through REA, to verify every screen.

## 6. My plan (roadmap)

1. Ship the new landing page, Quant Gym and Research page.
2. Run the HFT research regularly (last 4–6 months) so the Research page stays fresh.
3. Add an **order-book simulator** to the Gym (queue position, spread, price impact).
4. Add crypto, connect a real broker (Angel One SmartAPI), add an AI trading assistant, and use a real IPO data feed.
5. Become a production-quality, Groww/Zerodha-level experience that also trains quant-interview skills.

## 7. What I want from you

Please give me:

1. **Your top 10 UI/UX upgrades, ranked by impact.** For each: the problem it solves, what to change, which screen(s), and effort (S/M/L).
2. **Screen-by-screen critique and redesign ideas** for:
   - the landing page journey
   - the Dashboard
   - the stock page with chart and order pad
   - the Quant Gym hub and the market-making game
   - the Research page
   - the phone layout
3. **Motion ideas that go beyond Phenom but stay flat and tasteful.** Give exact specs (trigger, property, from → to, duration, easing) so they can be built directly with Motion 12 / CSS. Include micro-interactions for order fills, P&L changes, streaks and drill results.
4. **Gamification and learning UX** for the Quant Gym: progress, levels, streaks, skill radar, and how to make it addictive without being gimmicky.
5. **Visual assets.** Generate or write image prompts for:
   - a hero illustration set (flat, navy/blue/white with ₹ and $ coins and candlesticks)
   - six Gym drill icons or illustrations in one consistent style
   - an Open Graph social card
   - empty-state illustrations

   Keep them flat (no gradients) and on the palette above. If you can generate the images, do; otherwise give me prompts I can reuse.
6. **A 30–45 second promo video storyboard**, shot by shot with on-screen text and timings, that I can produce later.
7. **Accessibility and trust** improvements: contrast, focus, screen readers, and making "virtual money" obvious.
8. **Things I should NOT do**: common fintech-UI mistakes for this audience.

Format: clear headings, short bullet points, and concrete values (px, ms, hex) wherever possible.
