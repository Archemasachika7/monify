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

The Desk uses two data feeds:

- **NSE India's public MCP servers** supply the market monitor, turnover map and stock snapshot. They need no key. Live values run 1 to 3 minutes behind, without tick or order-book data. NSE provides the data for information and learning, not for commercial products, so read its terms before offering the Desk as a paid or commercial service. Set `NSE_MCP=off` to turn the feed off.
- **The app's price history** supplies the charts and quant models. NSE prices are not adjusted for splits and bonuses, so they never feed the models.

The server can call only the read-only NSE tools listed in `server/nseMcp.ts`.

[NSE MCP setup and terms](https://www.nseindia.in/nse-mcp)

## Run the tests

```text
npm test
```

A local PGlite database can be open in only one server at a time. Set `PGLITE_DIR` to a different folder before starting a second server.

## What is next

See the [feature plan](FEATURE_PLAN.md).
