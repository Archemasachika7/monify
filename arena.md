# Arena: KellyOS UI/UX, what held it back and what could be better

Written by Claude on 7 December 2026, at the owner's request. It covers two things:
- what I could not do in this project;
- what I would have done with full freedom.

This is opinion, not a task list. Nothing here is built. Pick ideas, test them on real people, then build.

## What held the design back

| Limit | Effect on the product |
|---|---|
| No new packages or downloads without asking | The 3D landing trip is hand-written WebGL2, with no three.js, Rive or Lottie. That works, but making more scenes is slow, and there are no designer-made animation files. |
| No sign-ups or paid services | There are no real-time Indian prices, no email service (so no "forgot password") and no installer signing, so Windows warns users. |
| NSE and SEBI rules | Indian prices can't come from NSE. A lawyer should check the whole idea of public paper trading. This limits how "live" the product can feel. |
| Native apps talk only to a server on the same PC | The download cards look like a normal product, but a stranger who downloads the app can't use it yet. That is the biggest UX gap. |
| Claude and ChatGPT edit the same folder | Each AI keeps its changes small and avoids the other's files. So the two AIs' styles never get properly unified (see "One design language" below). |
| No real users to watch | Every decision was checked with screenshots and tests, never with a person trying to place their first trade. |

## What is weak today (honest list)

1. **Two worlds.** The landing page is cream paper, a serif headline font (Rozha One) and banknote colours. The app is a dark terminal grid with mono numbers. Each looks good alone. Together, they feel like two products.
2. **Too many fonts.** Rozha One, Hind, the app's sans font and IBM Plex Mono, plus Segoe UI in the Windows app.
3. **The landing page is very long** (about 14,500 px on desktop). The 3D trip, the film, the story, the practice card, downloads and questions all compete. People who don't scroll to the end never see "Open app" in context.
4. **The name is KellyOS, but the Kelly idea is hidden.** No screen teaches bet sizing, which is the one idea the name promises.
5. **The first five minutes are not designed.** A new user gets money and an empty dashboard. "Practice money added" helps, but there is no guided first trade.
6. **Moving things.** The ticker, the films and the 3D trip all move. Reduced motion is respected, but there is no visible pause button on the ticker.
7. **Small things seen this week.** The chart tooltip could cover the range buttons on the practice card (fixed by adding space). The Windows ticker called USD/INR "closed" outside Indian hours (fixed).

## What I would build with full freedom

### 1. One design language: "the trading desk on paper"
Keep the dark terminal for the app, and make the landing page its daylight twin:
- the same grid;
- the same IBM Plex Mono numbers;
- the same lime.

Use Rozha One only for one big headline per screen. Drop Hind and use one sans font everywhere, including the Windows app, which can bundle the font.

### 2. Make Kelly the signature
Build a **Kelly sizer** that appears everywhere an order is placed:
- you enter how often you think you're right and what you win or lose;
- a bar shows "full Kelly", "half Kelly" and "what you chose";
- a 200-path simulation shows how each size could go, with ruin in red.

This would be the landing page's main demo, instead of the fictional index card. It teaches, it's honest about risk, and no other paper-trading app has it.

### 3. A 60-second first trade
After sign-up, take the user through these steps:
1. pick a stock;
2. see the price and when it was last updated;
3. pick a size with the Kelly sizer;
4. place the order;
5. see the fill with its charges.

Each step is one screen. The user can skip at any time. End with a "your first trade" card that gets saved to a journal.

### 4. Market replay
Let people replay a past day at 10× speed, with a pause button, and trade inside it. This fixes "the market is closed" in the evenings, when most students practise. It is legally safer than live prices, because the data is delayed by design.

### 5. A trade journal that coaches
After each closed trade, the journal asks three questions:
- Why did you enter?
- Did you follow your size?
- What would you change?

Every week it shows patterns, such as: "You cut winners after 1.2% on average." It gives no advice. It only shows the user their own data.

### 6. Native apps that work for anyone
- sign-in through the browser (OAuth device code) to the hosted server over HTTPS;
- a signed MSIX installer with auto-update and a winget listing;
- a release-signed APK, then a Play Store test track;
- haptics on Android for fills;
- a phone layout of the Desk designed for thumbs, not shrunk from the desktop.

### 7. Sound, very lightly
One soft "paper" sound for a fill and a different one for a cancel. They would be off by default and on only if the user turns them on. It makes practice feel real without casino effects.

### 8. Quant Gym leagues (no prizes)
Weekly challenges, such as "best Sharpe ratio with at most 5 trades", with anonymous rankings. There would be no money or prizes, because SEBI's rules forbid rewards for this.

### 9. Proof, not taste
I would run five short sessions with real users, each 20 minutes on a screen share, before polishing anything more. The aim is to measure:
- time to first trade;
- where people stop scrolling;
- whether they understand "practice money".

I would also set a speed budget and check it on every build: the landing page usable in under 2.5 s on a mid-range phone, and the app's first screen in under 1 s after login.

## If you change only three things

1. Put the Kelly sizer on the landing page and in the order ticket.
2. Make the landing page match the app: same grid, same numbers, fewer fonts, half the length.
3. Make the native apps sign in to the hosted server, so the download cards keep their promise.
