// Simulations for three Gym drills inspired by the open-source Market Lab project: a portfolio rotation
// simulator, a swing-structure reading quiz and a gap study. Every market here is random by construction,
// so no rule has a real edge. The drills teach what luck, costs and concentration look like.
import { normal, rng } from './gym'
import { gaps, structure, type Bar } from './structure'

export type Candle = Bar & { open: number }

/** Random daily candles. Each stock gets a small random drift, so some go up and some down by chance. */
export function randomCandles(seed: number, days: number, vol = 0.018): Candle[] {
  const r = rng(seed)
  const drift = 0.0004 * normal(r)
  const out: Candle[] = []
  let prev = 100
  for (let i = 0; i < days; i++) {
    const open = prev * Math.exp(0.003 * normal(r))
    const close = open * Math.exp(drift + vol * normal(r))
    const high = Math.max(open, close) * Math.exp(Math.abs(normal(r)) * vol * 0.4)
    const low = Math.min(open, close) * Math.exp(-Math.abs(normal(r)) * vol * 0.4)
    out.push({ open, high, low, close })
    prev = close
  }
  return out
}

/** Closes for `stocks` random stocks over `days` sessions. */
export function randomMarket(seed: number, stocks: number, days: number) {
  return Array.from({ length: stocks }, (_, k) => randomCandles(seed * 101 + k, days, 0.014 + 0.012 * rng(seed + k)()).map((c) => c.close))
}

export type Rotation = { slots: number; lookback: number; every: number; costBps: number }
export type RotationResult = { equity: number[]; turnover: number; rebalances: number }

/**
 * Every `every` sessions, rank stocks by their return over `lookback` sessions and hold the top `slots` in equal
 * weights. Between rebalances the holdings drift with prices. Each rebalance pays `costBps` on the value traded.
 * Starts at 100. With `slots` equal to the number of stocks this is an equal-weight portfolio of everything.
 */
export function rotate(closes: number[][], rule: Rotation): RotationResult {
  const days = closes[0]?.length ?? 0
  const stocks = closes.length
  let held = new Array<number>(stocks).fill(0)
  let cash = 100
  const equity: number[] = []
  let turnover = 0
  let rebalances = 0
  for (let t = 0; t < days; t++) {
    if (t > 0) held = held.map((value, i) => value * (closes[i][t] / closes[i][t - 1]))
    const total = cash + held.reduce((a, b) => a + b, 0)
    if (t >= rule.lookback && (t - rule.lookback) % rule.every === 0) {
      const ranked = closes.map((c, i) => ({ i, score: c[t] / c[t - rule.lookback] - 1 })).sort((a, b) => b.score - a.score)
      const chosen = new Set(ranked.slice(0, Math.min(rule.slots, stocks)).map((x) => x.i))
      const target = held.map((_, i) => (chosen.has(i) ? total / chosen.size : 0))
      const traded = target.reduce((sum, value, i) => sum + Math.abs(value - held[i]), 0)
      const cost = traded * rule.costBps / 10_000
      const scale = (total - cost) / total
      held = target.map((value) => value * scale)
      cash = 0
      turnover += traded / total
      rebalances++
    }
    equity.push(cash + held.reduce((a, b) => a + b, 0))
  }
  return { equity, turnover, rebalances }
}

/** Compound annual growth, worst fall from a peak, and Sharpe at a 0% rate, from a daily equity curve. */
export function curveStats(equity: number[]) {
  const n = equity.length
  if (n < 2) return { cagr: 0, maxDrawdown: 0, sharpe: 0 }
  let peak = equity[0]
  let maxDrawdown = 0
  const rets: number[] = []
  for (let i = 0; i < n; i++) {
    peak = Math.max(peak, equity[i])
    maxDrawdown = Math.min(maxDrawdown, equity[i] / peak - 1)
    if (i > 0) rets.push(equity[i] / equity[i - 1] - 1)
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length)
  return { cagr: (equity[n - 1] / equity[0]) ** (252 / (n - 1)) - 1, maxDrawdown, sharpe: sd === 0 ? 0 : (mean / sd) * Math.sqrt(252) }
}

/** The same rule on many random markets, against holding every stock in equal weights. */
export function spread(seed: number, markets: number, rule: Rotation, stocks = 30, days = 756) {
  return Array.from({ length: markets }, (_, k) => {
    const closes = randomMarket(seed + k * 7919, stocks, days)
    const mine = curveStats(rotate(closes, rule).equity)
    const all = curveStats(rotate(closes, { ...rule, slots: stocks }).equity)
    return { mine, all }
  })
}

export type SwingQuestion = { bars: Candle[]; at: number; high: boolean; answer: string; options: string[] }

/** A random chart cut two bars after a labelled swing, so the swing is just confirmed. */
export function swingQuestion(seed: number): SwingQuestion {
  for (let tries = 0; ; tries++) {
    const bars = randomCandles(seed + tries * 31, 90)
    const labelled = structure(bars).swings.filter((s) => s.label && s.index >= 30 && s.index <= 85)
    if (!labelled.length) continue
    const pick = labelled[Math.floor(rng(seed + tries)() * labelled.length)]
    return {
      bars: bars.slice(0, pick.index + 3),
      at: pick.index,
      high: pick.high,
      answer: pick.label,
      options: pick.high ? ['HH', 'LH'] : ['HL', 'LL'],
    }
  }
}

/** Share of three-bar gaps filled within each horizon, over many random markets. */
export function gapStudy(seed: number, markets: number, horizons = [5, 10, 20]) {
  let total = 0
  const filled = horizons.map(() => 0)
  for (let k = 0; k < markets; k++) {
    for (const gap of gaps(randomCandles(seed + k * 13, 250))) {
      if (gap.index > 250 - 1 - Math.max(...horizons)) continue
      total++
      horizons.forEach((h, j) => {
        if (gap.filledAt !== null && gap.filledAt - gap.index <= h) filled[j]++
      })
    }
  }
  return { total, rates: horizons.map((h, j) => ({ days: h, rate: total ? filled[j] / total : 0 })) }
}
