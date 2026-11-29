// Shared test data for the TypeScript models and the Rust engine (native/engine). All prices are made up.
// native/engine/tests/parity.rs works out the same results, under the same names.
import { defaultPeer, parseCommand } from '../../src/lib/desk'
import * as q from '../../src/lib/quant'
import { completedBars, performance, type History } from '../../src/lib/terminalMath'

export const FIXTURE = new URL('../../native/engine/tests/parity.txt', import.meta.url)
type Value = number | null

/** Twelve symbols that share a market move. S1 follows S0, and S3 and S7 each miss some days. */
export function histories(): History[] {
  const random = q.seededRandom(5)
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  const count = 500
  const market = Array.from({ length: count }, () => 0.007 * normal())
  const round = (value: number) => Number(value.toFixed(4))
  const closes: number[][] = []
  for (let s = 0; s < 12; s++) {
    let price = 100 + s * 10
    let gap = 0
    closes.push(market.map((move, i) => {
      if (s === 1) {
        gap = 0.8 * gap + 0.006 * normal()
        return 40 * Math.exp(0.7 * Math.log(closes[0][i] / 100) + gap)
      }
      price *= Math.exp(move * (s % 3) / 2 + 0.011 * normal())
      return price
    }))
  }
  return closes.map((series, s) => ({
    symbol: `S${s}`,
    bars: series.flatMap((close, i) => {
      const open = (i ? series[i - 1] : close) * Math.exp(0.004 * normal())
      const high = Math.max(open, close) * (1 + 0.008 * random())
      const low = Math.min(open, close) * (1 - 0.008 * random())
      if ((s === 3 && i % 97 === 50) || (s === 7 && i === 333)) return []
      return [{
        time: i, day: new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10),
        open: round(open), high: round(high), low: round(low), close: round(close), volume: 1,
      }]
    }),
  }))
}

const day = (text: string) => Number(text.replaceAll('-', ''))

/** What each command does, as plain text. Both languages write it the same way. */
export function commandLines() {
  const inputs = ['', 'tcs vol', '  VOL   tcs ', 'MON', 'INFY', 'NVDA GP', 'INFY US GP', 'TCS IN GP', 'NIFTY VOL', 'nifty50', 'SPX', 'M&M GP',
    'BAJAJ-AUTO GP', '500325.BO GP', 'BRK-B US', 'BRK.B US', 'BRK.C US', 'TOOLONGX US', '^GSPC DIST', '^', 'HDFCBANK ICICIBANK PAIR',
    'AAPL MSFT PAIR', 'PAIR AAPL MSFT', 'SBIN LAB', 'TRADE SBIN', 'TRADE', 'VOL GP', 'layout 2', 'LAYOUT 3', 'LAYOUT', 'LAYOUT 1 2', 'layout 01',
    '?', 'help', 'HELP ME', '<script>', 'TCS INFY', 'TCS TCS PAIR', 'A B C PAIR', 'constructor__', 'US', 'IN US', 'TCS IN IN', 'A'.repeat(40)]
  return inputs.map((input) => {
    const found = parseCommand(input)
    const text = found.kind === 'error' ? `error ${found.message}`
      : found.kind === 'panel' ? `panel ${found.code ?? '-'} ${found.symbol ?? '-'} ${found.peer ?? '-'}`
        : found.kind === 'link' ? `link ${found.code} ${found.symbol ?? '-'}`
          : found.kind === 'layout' ? `layout ${found.panes}` : found.kind
    return `command\t${input}\t${text}`
  }).concat(['TCS.NS', 'AAPL', 'SBIN.NS', '500325.BO', '^NSEI', '^NSEBANK', '^BSESN', 'SPY', 'QQQ', '^GSPC']
    .map((symbol) => `peer\t${symbol}\t${defaultPeer(symbol)}`))
}

export function results(data: History[]): [string, Value[]][] {
  const out: [string, Value[]][] = []
  const add = (name: string, values: Value[]) => { out.push([name, values]) }
  const bars = data[0].bars
  const returns = q.logReturns(bars)

  const random = q.seededRandom(4294967295)
  add('random', Array.from({ length: 8 }, () => random()))
  add('norm_cdf', [-6, -1.96, -0.1, 0, 0.1, 1.96, 6].map(q.normCdf))
  add('log_returns', returns)

  const summary = performance(bars.map((bar) => bar.close))
  add('performance', [summary.totalReturn, summary.maxDrawdown, summary.annualVol, summary.sharpe])

  // Half-hour bars around each US clock change, for several years. The last bar of each exchange day is kept.
  for (const market of ['IN', 'US'] as const) {
    const starts = [2023, 2024, 2025, 2026, 2027].flatMap((year) => [Date.UTC(year, 2, 5) / 1000, Date.UTC(year, 9, 29) / 1000])
    const raw = starts.flatMap((start) => Array.from({ length: 560 }, (_, i) => {
      const price = i % 53 === 7 ? 0 : 100 + i
      return { time: i % 61 === 3 ? -1 : start + i * 1800, open: price, high: price, low: price, close: price, volume: 1 }
    }))
    const now = Date.UTC(2027, 10, 5, 4, 30)
    add(`completed.${market}`, completedBars([...raw].reverse(), market, now).flatMap((bar) => [day(bar.day), bar.close]))
  }

  for (const { id } of q.VOL_MODELS) {
    add(`vol.${id}`, [2, 20, 60, 499, 500].map((window) => q.volatility(bars, window, id)))
    add(`rolling.${id}`, q.rollingVol(bars, 30, id).flatMap((point) => [day(point.day), point.value]))
    add(`cone.${id}`, q.volCone(bars, [10, 20, 40, 60, 90, 120, 480, 481], id)
      .flatMap((row) => [row.window, row.now, row.min, row.q25, row.median, row.q75, row.max, row.percentile]))
  }

  const spread = q.distribution(returns)!
  add('distribution', [spread.n, spread.mean, spread.sigma, spread.skew, spread.excessKurtosis, spread.beyond3,
    spread.normalBeyond3, spread.worst, spread.best])
  add('distribution.bins', spread.bins.flatMap((bin) => [bin.from, bin.to, bin.count, bin.normal]))
  add('distribution.none', [q.distribution(returns.slice(0, 59)), q.distribution(Array(80).fill(0.01))].map((found) => found && 1))

  // Repeated values check that the Rust version removes the right one as its window moves.
  const rounded = returns.map((value) => Math.round(value * 200) / 200)
  const days = bars.slice(1).map((bar) => bar.day)
  for (const [name, series, lookback, level] of [['var', returns, 250, 0.05], ['var.repeats', rounded, 100, 0.1]] as const) {
    const found = q.backtestVar([...series], days, lookback, level)!
    add(name, [found.n, found.breaches, found.expected, found.pValue])
    add(`${name}.points`, found.points.flatMap((point) => [day(point.day), point.actual, point.limit, Number(point.breach)]))
  }
  add('kupiec', [q.kupiec(250, 0, 0.05), q.kupiec(250, 12, 0.05), q.kupiec(250, 40, 0.05), q.kupiec(60, 60, 0.05)])

  const runs = {
    standard: { horizon: 126 },
    drift: { horizon: 20, paths: 1001, blockLength: 4, keepDrift: true, seed: 99 },
    single: { horizon: 1, paths: 1 },
    everyDay: { horizon: 15, paths: 333, blockLength: 1, seed: 4294967295 },
  }
  for (const [name, options] of Object.entries(runs)) {
    const found = q.bootstrapPaths(returns, options)!
    add(`scenarios.${name}`, [found.paths, found.horizon, found.chanceOfLoss, found.chanceOfDrawdown10, found.var95, found.shortfall95])
    add(`scenarios.${name}.bands`, found.bands.flatMap((band) => [band.p5, band.p25, band.p50, band.p75, band.p95]))
  }

  for (const [left, right, limit] of [[0, 1, 504], [2, 5, 504], [0, 3, 504], [7, 3, 200], [4, 8, 119], [4, 8, 118]]) {
    const found = q.pairAnalysis(data[left], data[right], limit)
    const name = `pair.${left}.${right}.${limit}`
    add(name, found ? [
      found.observations, day(found.from), day(found.to), found.hedgeRatio, found.correlation, found.tStat,
      found.critical.one, found.critical.five, found.critical.ten,
      ['cointegrated', 'weak', 'none'].indexOf(found.verdict), found.halfLife,
    ] : [null])
    add(`${name}.z`, found ? found.zScores.map((point) => point.value) : [null])
  }
  add('pair.same', [q.pairAnalysis(data[0], data[0]) && 1])
  add('ols.none', [q.ols([[1, 2], [2, 4], [3, 6]], [1, 2, 3]), q.ols([[1]], [1])].map((found) => found && 1))

  for (const [name, count, limit] of [['all', 12, 252], ['two', 2, 100], ['none', 2, 39]] as const) {
    const found = q.correlationMatrix(data.slice(0, count), limit)
    add(`correlation.${name}`, found
      ? [found.average, found.sessions, day(found.from), day(found.to), ...found.symbols.map((symbol) => Number(symbol.slice(1)))]
      : [null])
    add(`correlation.${name}.matrix`, found ? found.matrix.flat() : [null])
  }

  const inputs = [
    { spot: 100, strike: 100, days: 30, vol: 0.2, rate: 0.06 },
    { spot: 80, strike: 120, days: 365, vol: 0.55, rate: -0.01 },
    { spot: 2500, strike: 2400, days: 1, vol: 0.15, rate: 0 },
    { spot: 100, strike: 100, days: 0, vol: 0.2, rate: 0.06 },
  ]
  inputs.forEach((input, i) => {
    for (const kind of ['call', 'put'] as const) {
      const found = q.blackScholes({ ...input, kind })
      add(`option.${i}.${kind}`, found
        ? [found.price, found.delta, found.gamma, found.vega, found.theta, found.rho, found.chanceInMoney]
        : [null])
    }
  })
  add('implied', [0.5, 3, 12, 1000].flatMap((price) =>
    (['call', 'put'] as const).map((kind) => q.impliedVol(price, { ...inputs[0], kind }))))

  const sizes = [6, 6, 4, 3, 2, 2, 1, 0, -5, 0.01]
  for (const [width, height] of [[600, 400], [90, 700], [0, 10]]) {
    add(`treemap.${width}`, q.treemap(sizes.map((value, index) => ({ value, index })), (item) => item.value, width, height)
      .flatMap((tile) => [tile.item.index, tile.x, tile.y, tile.w, tile.h]))
  }
  return out
}

export function fixtureText() {
  const data = histories()
  return [
    '# Made-up prices and their expected results. To rebuild this file: npx tsx tests/engine/write.ts',
    ...data.flatMap(({ symbol, bars }) => bars.map((b) => `bar ${symbol} ${b.day} ${b.open} ${b.high} ${b.low} ${b.close}`)),
    ...commandLines(),
    ...results(data).map(([name, values]) => ['want', name, ...values.map(String)].join(' ')),
    '',
  ].join('\n')
}
