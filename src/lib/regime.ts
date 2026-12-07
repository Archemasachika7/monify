// Market mood: is the index trending, how directly is it moving, and how wide are its daily ranges
// compared with the last year. Rebuilt from the method in the open-source Market Lab project.
// It describes the recent past. It is not a forecast or advice.
// The same rules are in native/engine/src/regime.rs; both have tests on the same made-up charts.
import type { Bar } from './structure'

export type Trend = 'up' | 'down' | 'mixed'
export type Regime = {
  trend: Trend
  close: number
  ema50: number
  ema200: number
  /** Change of the 50-day average over the last 10 sessions, as a fraction. */
  slope50: number
  /** Net move over 10 sessions divided by the sum of daily moves: 1 is a straight line, near 0 is chop. */
  efficiency: number
  /** Average true range over 14 sessions, as a fraction of the close. */
  atrPct: number
  /** Where today's ATR sits among the last year's readings, 0 to 1. */
  atrRank: number
  /** Fear gauge: last close, change over 5 sessions, rank in the last year. */
  vix: { level: number; change: number; rank: number } | null
  /** Sessions in the 1-year rank window actually used. */
  window: number
}

export const YEAR = 260

export function ema(values: number[], days: number) {
  const alpha = 2 / (days + 1)
  const out: number[] = []
  values.forEach((v, i) => out.push(i === 0 ? v : out[i - 1] + alpha * (v - out[i - 1])))
  return out
}

/** Share of `past` below `today`, counting ties as half. 0.5 when every reading is the same. */
export function rank(past: number[], today: number) {
  if (!past.length) return 0.5
  const below = past.filter((v) => v < today).length
  const equal = past.filter((v) => v === today).length
  return (below + equal / 2) / past.length
}

/** Bars oldest first. Needs at least 210 sessions. */
export function regime(bars: Bar[], vix: number[] = []): Regime | null {
  const n = bars.length
  if (n < 210) return null
  const closes = bars.map((b) => b.close)
  const e50 = ema(closes, 50)
  const e200 = ema(closes, 200)
  const close = closes[n - 1]
  const ema50 = e50[n - 1]
  const ema200 = e200[n - 1]
  const trend: Trend = close > ema200 && ema50 > ema200 ? 'up' : close < ema200 && ema50 < ema200 ? 'down' : 'mixed'
  let path = 0
  for (let i = n - 10; i < n; i++) path += Math.abs(closes[i] - closes[i - 1])
  const efficiency = path > 0 ? Math.abs(close - closes[n - 11]) / path : 0

  const ranges: number[] = []
  for (let i = 1; i < n; i++) {
    const { high, low } = bars[i]
    const prev = closes[i - 1]
    ranges.push(Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev)))
  }
  const atr: number[] = []
  for (let end = 14; end <= ranges.length; end++) {
    let sum = 0
    for (let k = end - 14; k < end; k++) sum += ranges[k]
    atr.push(sum / 14 / closes[end])
  }
  const atrPct = atr[atr.length - 1]
  const past = atr.slice(Math.max(0, atr.length - YEAR - 1), -1)
  let fear: Regime['vix'] = null
  if (vix.length > 6) {
    const level = vix[vix.length - 1]
    fear = { level, change: level / vix[vix.length - 6] - 1, rank: rank(vix.slice(Math.max(0, vix.length - YEAR - 1), -1), level) }
  }
  return { trend, close, ema50, ema200, slope50: ema50 / e50[n - 11] - 1, efficiency, atrPct, atrRank: rank(past, atrPct), vix: fear, window: past.length }
}

/** Plain words for the reading: trend, movement and range. */
export function words(r: Regime): [string, string, string] {
  const trend = r.trend === 'up' ? 'Uptrend' : r.trend === 'down' ? 'Downtrend' : 'No clear trend'
  const movement = r.efficiency >= 0.4 ? 'Moving directly' : r.efficiency < 0.25 ? 'Choppy' : 'In between'
  const range = r.atrRank >= 0.7 ? 'Wide daily ranges' : r.atrRank < 0.3 ? 'Narrow daily ranges' : 'Usual daily ranges'
  return [trend, movement, range]
}

/** A sector's return over the last `days` sessions both share with the index, and the same minus the index's return. */
export function versus(sector: { day: string; close: number }[], index: { day: string; close: number }[], days: number) {
  const indexClose = new Map(index.map((bar) => [bar.day, bar.close]))
  const both = sector.flatMap((bar) => {
    const other = indexClose.get(bar.day)
    return other === undefined ? [] : [[bar.close, other] as const]
  })
  if (both.length < days + 1) return null
  const last = both[both.length - 1]
  const first = both[both.length - 1 - days]
  const own = last[0] / first[0] - 1
  return { own, gap: own - (last[1] / first[1] - 1) }
}
