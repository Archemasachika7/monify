# Monify launch plan

Written 7 December 2026. This is the owner's checklist for taking Monify live.
Everything in Monify uses practice money. No real trades, no real money, no crypto.

**How to read this:** each section says what is already built ("Done in code") and what only
you, the owner, can do ("You need to"). Prices and rules change: check the linked page before
you pay for anything or sign anything.

---

## Your to-do list (short version)

1. Name: **KellyOS** (chosen and renamed on 7 December 2026). `kellyos.com` and `kellyos.app` are in use; `kellyos.in`, `getkellyos.com` and `kellyoslabs.com` showed no website. Check a registrar and the trademark register, then buy one.
2. Replace the Logo.dev secret key. It was posted in a chat, so treat it as public.
3. Choose hosting (section 7) and create the account. Set the env vars listed there.
4. Decide on the forecast (section 2). If yes: create a Hugging Face account and an Inference
   Endpoint, then set `MONIFY_FORECAST_URL` and `MONIFY_FORECAST_KEY`.
5. Decide on live prices (section 3). Ask Angel One (or the broker you choose) in writing whether
   showing its prices to other users is allowed.
6. Have the terms, privacy and consent text (section 5) checked by a lawyer, then ask an AI to
   add the consent step to sign-up.
7. Decide which branches to merge into `main` (see "Branches" at the end).

---

## 1. Name

Monify is fine for testing but sounds like many money apps. Below are serious names with a story,
in the way trading firms are named.

**How the big firms got their names**
- **Jane Street**: named after Jane Street in New York, where the firm's first office was.
- **Hudson River Trading**: named after the Hudson River, beside its New York office.
- **Optiver**: comes from "options", the firm's first business in Amsterdam (not fully verified).

So: a real place, a real object or a craft word. Not a made-up "-ify" word.

| Name | Why it fits | .com | .in | .app |
|---|---|---|---|---|
| **Horniman** | Horniman Circle in Mumbai, near where Bombay's first brokers met | in use | no DNS | no DNS |
| **Mint Road** | The Mumbai road named after the Bombay Mint, where money was made | in use | no DNS | in use |
| **Banyan Desk** | Bombay's brokers traded under a banyan tree before the exchange had a building | in use | no DNS | no DNS |
| **Dalal Row** | Dalal Street is the home of Indian markets; "row" keeps it plain | no DNS | no DNS | no DNS |
| **Intaglio** | The printing method used for banknotes; fits the banknote look of the app | no DNS | no DNS | in use |
| **Proof Sheet** | A printer's test sheet before the real run, like testing a strategy before real money | no DNS | in use | in use |
| **Kerbside** | Early traders who dealt on the street kerb | in use | in use | in use |
| **Ledgerline** | A line in a ledger: careful records of every trade | in use | no DNS | in use |
| **Watermark Desk** | The watermark proves a note is real; the desk proves an idea works | no DNS | no DNS | no DNS |
| **Tenth Tick** | A tick is the smallest price move; patience over ten of them | no DNS | no DNS | no DNS |

"No DNS" only means the name has no website address set up today. It does **not** mean the domain
is free to buy or that no one owns the trademark. Before choosing:
- check the domain at a registrar (for example GoDaddy, Namecheap or Cloudflare);
- search the Play Store and the App Store for the name;
- search the Indian trademark register (ipindia.gov.in), class 36 (finance) and class 9 (software).

**Owner's final choice (7 December 2026): KellyOS**, renamed in the app the same day. The idea behind it, from the earlier pick Half Kelly: The Kelly formula says how much of your money to put on a bet; careful traders use half of it. It fits an app that teaches sizing and testing before real money. On 7 December, `halfkelly.com` was in use, while `halfkelly.in`, `halfkelly.app` and `halfkellylabs.com` showed no website.

Other quant-style names checked the same day, with no website on .com, .in or .app: Third Moment, Dalal Sigma, Kelly Mint, Tenth Sigma, Markov Mint, Sharpe Row, Brownian Lane.

Nothing was renamed in the code. When you choose, ask an AI to rename it in one commit.

---

## 2. AI forecasts

### What is built (done in code)
- A **"1 week" / "1 month" forecast button** on the Stock screen and under a backtest on the
  Scripts screen (`src/components/app/ForecastButton.tsx`).
- The server endpoint `POST /api/forecast` (`server/forecastApi.ts`). It sends only the stock's
  last 512 public daily closing prices to a hosted model. It never sends user data.
- If the model is not set up, the screen says **"Forecast not set up"**. It never shows made-up
  numbers.
- Every result is labelled as a **simulation, not advice**: a middle path and a range that holds
  "8 in 10 simulated outcomes".
- Limits: 30 forecasts per account per hour, and a 6-hour cache per stock.
- A ready model handler for Hugging Face: `tools/forecast/handler.py` (not run yet).
- Separately, another AI built a free **in-browser forecast** (IBM Granite TTM, `src/lib/forecast.ts`,
  `public/models/`). It is uncommitted on this branch. Both can live side by side.

### Model comparison

| Model | Size | Licence | Good for | Notes |
|---|---|---|---|---|
| **Chronos-Bolt (Amazon)** | 9M–205M | Apache-2.0 | Daily prices, quick on CPU | Gives a range (quantiles) directly. Easy Hugging Face support. |
| **TimesFM 2.5 (Google)** | 200M | Apache-2.0 | Long histories | Strong, needs more setup; best on a GPU. |
| **Moirai 2.0 (Salesforce)** | small–base | check each size (some Salesforce weights are non-commercial) | Many related series | Check the licence before a paid app. |
| **TimeGPT (Nixtla, hosted API)** | closed | paid API | No hosting work | Free tier about 50 calls a month; then about $99/month. Your request data goes to Nixtla. |

On the public GIFT-Eval leaderboard none of these clearly beats the others on daily data.
Stock prices are very hard to predict, so treat every model as a "range of possible paths".

### Recommendation
**Chronos-Bolt base, zero-shot (no fine-tuning), on a Hugging Face Inference Endpoint.**
- Zero-shot means the model is used as it is. No user data and no NSE data is used for training.
- It is small enough to run on a CPU endpoint, which is cheap.
- It returns a low, middle and high path, which is what the screen shows.

**Kaggle notebook:** use it only to *test* the model on 4–5 years of daily prices (for example,
compare its 1-week range with what really happened). Do not fine-tune on NSE downloads: NSE's
terms limit how its data may be used. If you ever want to fine-tune, use data from a provider whose
licence allows it, and write down the licence.

**User data and consent:** forecasts use only public closing prices. Monify must never train a
model on users' trades or strategies unless the user ticks a separate, off-by-default box (see
section 5). Today no user data is sent anywhere.

### You need to
1. Create a Hugging Face account.
2. Create a model repository with `tools/forecast/handler.py` and `tools/forecast/requirements.txt`.
3. Create an Inference Endpoint from it (CPU is enough to start). Hugging Face bills by the hour
   while it runs; you can set it to sleep when idle. Check the price on its pricing page.
4. Create an access token that can call the endpoint.
5. Set on the server:
   - `MONIFY_FORECAST_URL` = the endpoint URL (must start with `https://`)
   - `MONIFY_FORECAST_KEY` = the token
   - `MONIFY_FORECAST_MODEL` = `Chronos-Bolt base` (a label shown on screen; optional)

---

## 3. Live prices

Already shown on every app screen: a moving ticker of NIFTY 50, SENSEX, BANK NIFTY, S&P 500, NASDAQ and USD/INR, from delayed public quotes.

NSE's own live data **stays off** (`NSE_MCP=off`). NSE's terms bar using it for virtual trading or
simulation without written permission.

| Provider | What it offers | Cost | Needs | Can Monify show it to all users? |
|---|---|---|---|---|
| **Angel One SmartAPI** | Trading API, live quotes (WebSocket), historical candles | Free | An Angel One account and an API key | **Not confirmed.** I found no clear rule on showing prices to other people. Ask Angel One in writing. |
| **Zerodha Kite Connect** | Trading API; the ₹500/month plan adds live WebSocket and historical data | Personal plan free (no data); Connect ₹500/month | A Zerodha account | **Not confirmed.** The plan is meant for your own use. Ask Zerodha in writing. |
| **Groww Trade API** | Trading API with live data on the paid plan | About ₹499/month (from secondary sources) | A Groww account | **Not confirmed.** Ask Groww in writing. |

Broker APIs are licensed to **one account holder for their own use**. Showing those prices to
every Monify user is "redistribution", which exchanges usually charge for through a licensed data
vendor. Until a broker or vendor confirms in writing:
- keep using delayed or end-of-day public data for everyone;
- or let each user connect **their own** broker API key, so each user sees only their own data.
  (Monify's server can already read Angel One keys: `ANGEL_ONE_*` in `.env.example`.)

For full redistribution rights the proper route is an NSE-licensed data vendor (for example
TrueData or Global Datafeeds). Ask them for a quote for "display in a practice trading app".

### News headlines
The Desk's news panel is off until `MONIFY_NEWS_KEY` is set (`server/news.ts`). It keeps only the headline, source, time and link. Finnhub's free plan is for personal use only; read Marketaux's terms (or pay for a commercial plan) before a public launch. Google News feeds are not used because they are not licensed for reuse.

### You need to
- Write to Angel One (or your chosen broker) and ask: "May I show your quotes to other users of
  my practice trading app?" Keep the answer.
- Until then, do not turn on any feed that shows one person's live data to everyone.

---

## 4. Charges and tax

**Done in code:** a "What you'd actually keep" view on the dashboard (wallet), on Holdings
(portfolio) and under every backtest. One tested module in TypeScript (`src/lib/keep.ts`, tests in
`tests/keep.test.ts`) and the same in Rust (`native/engine/src/keep.rs`).

Rates used, **checked on 7 December 2026**:

| Item | Delivery (held overnight) | Intraday (same day) |
|---|---|---|
| Brokerage | ₹0 | lower of ₹20 or 0.03% per order |
| STT | 0.1% on buy and sell | 0.025% on sell |
| NSE transaction charge | 0.00307% | 0.00307% |
| BSE transaction charge | 0.00375% | 0.00375% |
| SEBI fee | ₹10 per crore | ₹10 per crore |
| GST | 18% on brokerage + transaction + SEBI fees | same |
| Stamp duty | 0.015% on buy | 0.003% on buy |
| DP charge | ₹15.34 per stock per sell day | none |

Source for the charges: Zerodha's charges page, https://zerodha.com/charges.

Tax (Income Tax Act; Budget 2026 did not change these for listed shares):
- **Short-term gain** (held 12 months or less): 20%.
- **Long-term gain** (held more than 12 months): 12.5% on gains above ₹1.25 lakh a financial year.
- **Intraday profit**: added to income and taxed at your slab rate (the screen lets you pick it).
- 4% health and education cess on the tax.
- STT cannot be subtracted from gains.
- A short-term loss can reduce a long-term gain, not the other way round. Intraday losses can only
  reduce intraday profits.

Source for tax: https://incometaxindia.gov.in.
Each broker's brokerage and DP charge differ; Monify uses Zerodha's as a common example.
The screen says "Not tax advice". US stocks are not included.

**You need to:** check these rates once a year (after each Budget, usually 1 February). They live
in one place per language: `RATES` in `src/lib/keep.ts` and the constants at the top of
`native/engine/src/keep.rs`.

---

## 5. Terms, privacy and consent

**Yes, a consent step is needed before sign-up.** India's Digital Personal Data Protection Act
2023 and its rules ask for clear, specific consent before you collect personal data, plus a plain
notice of what you collect and why. Today Monify's sign-up has no terms or privacy link.

**Draft wording (have a lawyer check it):**

> **Before you start**
> Monify is a practice app. All money here is virtual. You cannot buy or sell real shares or
> withdraw money. Nothing in Monify is investment advice, and forecasts are simulations.
>
> We keep your email, a scrambled (hashed) password, and the practice trades you make. We use them
> only to run your account. We do not sell them. You can delete your account and its data at any
> time from Account settings.
>
> ☐ I have read the [Terms](/terms) and the [Privacy notice](/privacy), and I agree to them. *(required)*
> ☐ Monify may use my practice trades, without my name, to improve its tools. *(optional, off by default)*

Also needed:
- a `/terms` page and a `/privacy` page;
- a working "delete my account" button (check that it exists before launch);
- a contact email for privacy questions (a "grievance officer" under the Act).

**You need to:** get the text checked, then ask an AI to add the two pages and the tick boxes to
sign-up, and to store the date and version of what each user agreed to.

---

## 6. Sign-in (auth)

**Recommendation: keep Monify's own sign-in.** It is already built:
- passwords are hashed with scrypt (`server/auth.ts`);
- sessions use an `httpOnly`, `SameSite=Lax` cookie;
- login is rate-limited, and orders are limited to 60 a minute per account.

Moving to Supabase Auth would add Google sign-in and email checks, but it means a second service,
a database move, and rewriting sign-in. Not worth it for launch day.

Missing pieces to add later: email verification and "forgot password". Both need an email sender.

**You need to (only if you want email features):** create an account with an email service (for
example Resend or Amazon SES), verify your domain, and set its key on the server as a new env var.

If you prefer Supabase later: create a Supabase project, turn on Email (and Google) sign-in, and
give an AI the project URL and the publishable key. Never paste the service-role key in a chat.

---

## 7. Hosting (replacing Antideploy)

Monify is one Docker container (`Dockerfile`: builds the web app and runs the Hono server) plus a
Postgres database (`DATABASE_URL`). Without `DATABASE_URL` it uses a local file database, which is
**not** safe for a real server.

**Recommendation: Render** (simple, runs the Dockerfile as it is, managed Postgres, Singapore region).

| Host | Rough cost (check the vendor page, prices change) | Notes |
|---|---|---|
| **Render** | small web service + Postgres from about $6/month | Easiest. Singapore region is close to India. |
| Fly.io | small VM about $2/month + managed Postgres about $38/month | Cheaper app, dearer database. |
| Railway | $5 trial, then pay for use | Simple, but costs are harder to predict. |

### Steps on Render
1. Create a Render account and connect your private GitHub repository.
2. Create a **Postgres** database (Singapore region). Copy its **internal** connection string.
3. Create a **Web Service** from the repository, runtime **Docker**, same region.
4. Set the environment variables below.
5. Deploy from a release branch you have checked, not straight from work in progress.
6. Add your domain in Render, then add the DNS record it shows at your registrar.

### Environment variables for the server
| Variable | Value |
|---|---|
| `DATABASE_URL` | Render's internal Postgres URL |
| `MONIFY_HOST` | `0.0.0.0` (already set in the Dockerfile) |
| `PORT` | set by Render; leave it |
| `NODE_ENV` | `production` (already set in the Dockerfile) |
| `MONIFY_TRUSTED_PROXY_IPS` | Render's proxy addresses, so rate limits see the real visitor address |
| `CRON_SECRET` | a long random string |
| `NSE_MCP` | `off` |
| `MONIFY_MCP` | `off` (or `read` after reading FEATURE_PLAN.md) |
| `LOGO_DEV_SECRET_KEY` | the **new** Logo.dev key (replace the leaked one) |
| `MONIFY_FORECAST_URL`, `MONIFY_FORECAST_KEY`, `MONIFY_FORECAST_MODEL` | only if you set up the forecast |
| `ANGEL_ONE_*`, `ALPACA_*` | only if you use those price sources (see section 3) |
| `VITE_RELEASE_REPO` | build time: `owner/name` of the repository whose releases hold the app downloads |

Every variable is described in `.env.example`. Never put real values in that file.

---

## What was built on 7 December 2026

| Piece | State |
|---|---|
| a. Charges and tax: "What you'd actually keep" (web + Rust, tested) | Done, committed |
| b. Android test app colours (banknote green, lime `#dfe650`, reduced motion) | Done, committed |
| b. Native app: reduced-motion support and "test here for a week or more" wording | Done, committed |
| b. First-open money intro and wallet deposit animation | Native intro films committed. Web dashboard counts the practice money in once, with an "added to your wallet" note |
| Moving market ticker with USD/INR on every app screen; terminal look inside the app | Done, committed |
| c. 1-week / 1-month forecast button and server endpoint | Done, committed; needs the model keys |
| d. Terminal | Checked. The Desk is keyboard-first already (`/` command line, Alt+1–4, history). Placing orders from the command line is **left** |
| e. Speed | Checked. Screens, charts, the code editor and the 3D world load only when needed. First load is about 177 kB of zipped JavaScript |
| f. 404 page, crash page, order rate limit, env vars documented, secrets scan of tracked files | Done, committed |
| f. Content-Security-Policy | Still "report only". Switch it to enforce after a week with no reports |

## Branches

| Branch | What it adds over `main` | Merge? |
|---|---|---|
| `feature/native-login-zoom` (current) | Everything from today, including the other AIs' native films, in-browser forecast, news, assistant, mood and gym work (all committed on 7 December) | Yes, when you are happy with it |
| `model-export` | A GitHub workflow that exports IBM Granite TTM to ONNX for the in-browser forecast | Yes, if you keep the in-browser forecast |
| `origin/build/android-rust-monify-20261201` | Older Android Rust engine; `main` already has most of it | Probably not; check for anything missing first |
| `feature/price-checks-and-reports` | Nothing new | No (already in `main`) |
