# Monify

Monify is a paper-trading and quantitative research workspace. Each practice account starts with ₹10,00,000 and $10,000 of virtual cash. You can track Indian and US stocks, place paper orders, backtest strategies, and work through Quant Gym drills.

## Run locally

Use Node.js 20 or newer.

```text
npm ci
npm run build
npm start
```

Open [Monify on localhost](http://localhost:8787). The server uses an embedded PGlite database in `.data` by default. During frontend development, run `npm run dev:server` and `npm run dev` in separate terminals.

## Use Python for research

1. Open **Scripts → Python backtest**. Load a stock’s daily candles or the included Reliance practice dataset.
2. Download the candles CSV. Run your script locally or download the standard-library Python example from the same screen.
3. Export a CSV with the header `time,side,quantity`. Each `time` is the Unix timestamp copied from a candle, each side is `BUY` or `SELL`, and each quantity is a positive whole-share count. Use one signal per candle and leave the last candle out of the signals.
4. Import the CSV to review the fills, ending value, return, and maximum drawdown.

The replay fills signals at the next candle’s open with simplified fees. It skips orders that exceed available cash or shares. It uses a separate starting balance and has no effect on the paper account.

## Configure optional Angel One quotes

Set `ANGEL_ONE_API_KEY` and `ANGEL_ONE_JWT` in the server environment. Use a current SmartAPI access token and set the optional client IP and MAC headers in `.env.example` to match your SmartAPI setup. Keep these values on the server. For local development, create a `.env` file based on `.env.example` and start the built app with `node --env-file=.env --import tsx server/index.ts`.

The server uses SmartAPI for supported NSE and BSE equity quotes and for Nifty 50, Sensex, and Bank Nifty quotes and charts. If SmartAPI data is unavailable, Monify uses Yahoo Finance and labels the source on the quote and chart. Yahoo Finance also supplies symbol search and historical charts for Indian equities. Order execution happens inside Monify’s paper account.

[Angel One SmartAPI documentation](https://smartapi.angelone.in/docs)

## Configure real-time US stock data

Set `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY` in the server environment. The default `ALPACA_DATA_FEED=iex` provides real-time data from IEX on Alpaca’s free Basic plan. With an eligible plan, `ALPACA_DATA_FEED=sip` uses consolidated data across US exchanges.

With both keys configured, US stock and ETF quotes and charts use Alpaca. Without Alpaca keys, Monify uses the existing Yahoo Finance feed. The S&P 500 and Nasdaq Composite index values currently use Yahoo Finance. On Antideploy, set the keys in the app’s environment variables and redeploy.

[Alpaca data plans and authentication](https://docs.alpaca.markets/us/docs/about-market-data-api)

## Use the Desk

Open **Desk** for a full-screen workspace driven by the keyboard. Press `/`, then type a ticker and a code, such as `TCS VOL`, `HDFCBANK ICICIBANK PAIR`, `INFY US GP` or `LAYOUT 2`. A new ticker updates every pane that is not pinned. Press `?` to see every command.

The charts and quant models use the app's price history. Daily Yahoo bars that only repeat the last close with no volume are removed, because they are placeholders, not trading sessions.

**NSE data is off by default.** The market monitor, turnover map and stock snapshot need it. NSE's terms bar using its data for virtual trading or simulation, and bar storing it without written permission. Set `NSE_MCP=on` only with NSE's written permission. Read "Decision needed" in the [feature plan](FEATURE_PLAN.md) before any public deployment.

[NSE terms of use](https://www.nseindia.com/static/nse-terms-of-use)

## Connect an AI app or terminal

Monify has an MCP server at `/mcp`. Any app that supports MCP over Streamable HTTP and bearer tokens can use it. Apps that only support OAuth sign-in cannot connect yet.

**It is off by default.** Choose a setting with `MONIFY_MCP`:

| Setting | What it allows |
|---|---|
| `off` | Nothing |
| `read` | Research, demo portfolio and orders, and the watchlist. Viewing the portfolio or orders can also fill open demo orders |
| `paper` | Everything in `read`, plus placing and canceling demo orders with virtual money |

MCP shares price data with outside apps, and `paper` adds more ways to paper trade. Read "Decision needed" in the [feature plan](FEATURE_PLAN.md) before turning it on for a public server. No tool can place real trades, move real money, run code or manage tokens.

Create a token under **Account menu > Connect AI**. Each token is shown once, stored as a hash, limited to the permissions you choose, and expires. The same page has setup steps for Claude Code, Codex, Gemini CLI, Cursor, VS Code, the terminal and SSH.

To use the Claude Code plugin from this folder, set `MONIFY_URL` and `MONIFY_TOKEN`, then run:

```text
claude --plugin-dir ./plugins/monify
```

## Add app downloads

People can install the web app from their browser on Windows, Android, Mac, iPhone and iPad. The landing page shows an installer button only if the latest GitHub release has that file: `Monify-windows-setup.exe`, `Monify-android.apk` or `Monify-mac.dmg`. Public installers have not been built. The private [test apps](apps/README.md) open Monify running on your PC, so do not publish them. After publishing a public release, build the site with `VITE_RELEASE_REPO=owner/name`. iPhone and iPad apps need TestFlight or the App Store instead.

## Run the native Windows app

The private Windows test app is written in Rust and does not use a web view. It connects only to Monify on your PC. See [native/README.md](native/README.md) for how to run and build it, the measured results and what is missing.

## Run the tests

```text
npm test
```

A local PGlite database can be open in only one server at a time. Set `PGLITE_DIR` to a different folder before starting a second server.

## What is next

See the [feature plan](FEATURE_PLAN.md).

## Landing page downloads

The landing page shows an app download button only when its file exists. It uses the public GitHub release first, if `VITE_RELEASE_REPO` is set. Otherwise, it uses files from `.data/downloads`, or the folder set in `MONIFY_DOWNLOADS`: `Monify-windows-setup.exe`, `Monify-android.apk` and `Monify-mac.dmg`. Git and Docker builds leave out `.data`, so test apps are not published by accident. The current test apps connect only to Monify on your PC. Do not copy them to a public server.

The Claude plugin download is `public/cli/monify-claude-plugin.zip`. After changing `plugins/monify`, go to the `plugins` folder and rebuild it with `tar.exe -a -c -f ../public/cli/monify-claude-plugin.zip monify` in Windows PowerShell.

The `monify` preview allows MCP demo trading, but accepts connections only from this PC. MCP stays off everywhere else unless you turn it on.
