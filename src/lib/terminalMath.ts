import type { Bar, MarketSource } from './api'

export type Market = 'IN' | 'US'
export type DailyBar = Bar & { day: string }
export type History = { symbol: string; bars: DailyBar[]; source?: MarketSource }

const dateFormat = {
  IN: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }),
  US: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }),
}
const indiaIndices = new Set(['^NSEI', '^NSEBANK', '^BSESN', '^INDIAVIX'])
const sessionsPerYear = 252

export function parseSymbol(value: string) {
  const symbol = value.trim().toUpperCase()
  return /^(?:\^[A-Z0-9]{1,12}|[A-Z0-9&-]{1,20}\.(?:NS|BO)|[A-Z]{1,6}(?:-[A-Z]|\.[AB])?)$/.test(symbol) ? symbol : null
}

export function marketOf(symbol: string): Market {
  return /\.(NS|BO)$/.test(symbol) || indiaIndices.has(symbol) || symbol.startsWith('^CNX') ? 'IN' : 'US'
}

export function validEventDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

export function completedBars(bars: Bar[], market: Market, now = Date.now()): DailyBar[] {
  const date = dateFormat[market]
  const today = date.format(now)
  const byDay = new Map<string, DailyBar>()
  for (const bar of bars) {
    if (!Number.isFinite(bar.time) || bar.time <= 0) continue
    if (![bar.open, bar.high, bar.low, bar.close].every((price) => Number.isFinite(price) && price > 0)) continue
    const day = date.format(bar.time * 1000)
    if (day >= today) continue
    const prior = byDay.get(day)
    if (!prior || prior.time < bar.time) byDay.set(day, { ...bar, day })
  }
  return [...byDay.values()].sort((left, right) => left.time - right.time)
}

export const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

export function covariance(x: number[], y: number[]) {
  if (x.length < 2 || x.length !== y.length) return 0
  const xMean = mean(x)
  const yMean = mean(y)
  return x.reduce((sum, value, i) => sum + (value - xMean) * (y[i] - yMean), 0) / (x.length - 1)
}

export const stdev = (values: number[]) => Math.sqrt(covariance(values, values))

function drawdown(values: number[]) {
  let peak = 0
  let worst = 0
  for (const value of values) {
    peak = Math.max(peak, value)
    worst = Math.max(worst, 1 - value / peak)
  }
  return worst
}

export function performance(values: number[]) {
  const changes = values.slice(1).map((value, i) => value / values[i] - 1)
  const sigma = stdev(changes)
  return {
    totalReturn: values[values.length - 1] / values[0] - 1,
    maxDrawdown: drawdown(values),
    annualVol: sigma * Math.sqrt(sessionsPerYear),
    sharpe: sigma > 1e-12 ? mean(changes) / sigma * Math.sqrt(sessionsPerYear) : null,
  }
}

export function screenRow(history: History) {
  const bars = history.bars
  if (bars.length < 22) return null
  const last = bars[bars.length - 1]
  const closes = bars.map((bar) => bar.close)
  const prior = bars.slice(-21, -1)
  const high = Math.max(...prior.map((bar) => bar.high))
  const averageVolume = mean(prior.map((bar) => bar.volume))
  const annual = performance(closes.slice(-253))
  const lookback = (window: number) => closes.length > window ? last.close / closes[closes.length - 1 - window] - 1 : null
  return {
    symbol: history.symbol, source: history.source, day: last.day, close: last.close,
    return20: lookback(20), return63: lookback(63), return126: lookback(126),
    annualVol: annual.annualVol, maxDrawdown: annual.maxDrawdown,
    above50: bars.length >= 50 && last.close > mean(closes.slice(-50)),
    has50: bars.length >= 50,
    breakout: last.close > high,
    volumeRatio: averageVolume > 0 && last.volume > 0 ? last.volume / averageVolume : null,
    turnover: averageVolume > 0 ? mean(prior.map((bar) => bar.close * bar.volume)) : null,
    sessions: bars.length,
  }
}

// A gap in any input breaks that return interval. Keep common endpoints for charting
// and require adjacent observations on every asset for daily covariance and risk.
export function align(histories: History[], limit: number) {
  if (!histories.length) return { rows: [], returns: [] }
  const maps = histories.map((item) => new Map(item.bars.map((bar, index) => [bar.day, { ...bar, index }])))
  const rows = histories[0].bars.flatMap(({ day }) => {
    const readings = maps.map((map) => map.get(day))
    if (readings.some((reading) => !reading)) return []
    return [{ day, readings: readings.map((reading) => reading!) }]
  }).slice(-(limit + 1))
  const returns = rows.slice(1).flatMap((row, i) => {
    const prior = rows[i].readings
    if (row.readings.some((reading, j) => reading.index !== prior[j].index + 1)) return []
    return [{ day: row.day, values: row.readings.map((reading, j) => reading.close / prior[j].close - 1) }]
  })
  return { rows, returns }
}

export function compareHistories(asset: History, benchmark: History, limit: number) {
  const { rows, returns } = align([asset, benchmark], limit)
  if (returns.length < 20) return null
  const x = returns.map((row) => row.values[0])
  const y = returns.map((row) => row.values[1])
  const cov = covariance(x, y)
  const assetStd = stdev(x)
  const benchmarkStd = stdev(y)
  const rebased = [0, 1].map((i) => rows.map((row) => 100 * row.readings[i].close / rows[0].readings[i].close))
  return {
    sessions: returns.length, from: rows[0].day, to: rows[rows.length - 1].day, rebased,
    assetReturn: rebased[0][rebased[0].length - 1] / 100 - 1,
    benchmarkReturn: rebased[1][rebased[1].length - 1] / 100 - 1,
    correlation: assetStd && benchmarkStd ? Math.max(-1, Math.min(1, cov / (assetStd * benchmarkStd))) : null,
    beta: benchmarkStd ? cov / benchmarkStd ** 2 : null,
    trackingError: stdev(x.map((value, i) => value - y[i])) * Math.sqrt(sessionsPerYear),
  }
}

export function portfolioRisk(histories: History[], weights: number[], shockPct: number) {
  if (!histories.length || histories.length !== weights.length) return null
  const { returns } = align(histories, sessionsPerYear)
  if (returns.length < 30) return null
  const daily = returns.map((row) => row.values.reduce((sum, value, i) => sum + value * weights[i], 0))
  const sigma = stdev(daily)
  const sorted = [...daily].sort((a, b) => a - b)
  const tail = sorted.slice(0, Math.ceil(sorted.length * 0.05))
  const worstIndex = daily.indexOf(sorted[0])
  const curve = [100]
  for (const value of daily) curve.push(curve[curve.length - 1] * (1 + value))
  const riskyWeight = weights.reduce((total, weight) => total + weight, 0)
  return {
    sessions: daily.length, tailSessions: tail.length,
    annualVol: sigma * Math.sqrt(sessionsPerYear),
    var95: -tail[tail.length - 1], shortfall95: -mean(tail),
    maxDrawdown: drawdown(curve), worstDay: returns[worstIndex].day, worstReturn: daily[worstIndex],
    shockReturn: shockPct * riskyWeight, curve,
    riskShares: histories.map((_, i) => sigma > 1e-12
      ? weights[i] * covariance(returns.map((row) => row.values[i]), daily) / sigma ** 2
      : null),
  }
}

export function eventStudy(asset: History, benchmark: History, eventDay: string, afterClose: boolean) {
  const { rows } = align([asset, benchmark], Infinity)
  const event = rows.findIndex((row) => afterClose ? row.day > eventDay : row.day >= eventDay)
  if (event <= 0) return null
  const baseline = rows[event - 1]
  const first = rows[event]
  // A missing price on one side should not quietly turn a one-session window into two sessions.
  if (first.readings.some((reading, i) => reading.index !== baseline.readings[i].index + 1)) return null
  const windows = [1, 5, 10, 20].map((sessions) => {
    const last = rows[event + sessions - 1]
    const available = last && last.readings.every((reading, i) => reading.index === baseline.readings[i].index + sessions)
    const assetReturn = available ? last.readings[0].close / baseline.readings[0].close - 1 : null
    const benchmarkReturn = available ? last.readings[1].close / baseline.readings[1].close - 1 : null
    return {
      sessions, end: available ? last.day : null, assetReturn, benchmarkReturn,
      relative: assetReturn !== null && benchmarkReturn !== null ? assetReturn - benchmarkReturn : null,
    }
  })
  return { baseline: baseline.day, firstSession: first.day, windows }
}
