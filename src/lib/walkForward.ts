import { performance, type DailyBar } from './terminalMath'

export type RuleFamily = 'trend' | 'momentum' | 'breakout'
type Rule = { label: string; exposure: (index: number) => 0 | 1 }
type Simulation = { equity: number; invested: 0 | 1; switches: number; cost: number }

const TRAIN = 126
const TEST = 42
// The first decision uses the bar before training starts, and 100-day momentum looks 100 bars further back.
const WARMUP = 101
const starting = (): Simulation => ({ equity: 100, invested: 0, switches: 0, cost: 0 })

export const RULE_LABELS: Record<RuleFamily, string> = {
  trend: 'Moving-average trend',
  momentum: 'Price momentum',
  breakout: 'High/low breakout',
}

function rules(family: RuleFamily, bars: DailyBar[]): Rule[] {
  const closes = bars.map((bar) => bar.close)
  const cumulative = [0]
  for (const close of closes) cumulative.push(cumulative[cumulative.length - 1] + close)
  const average = (i: number, days: number) => (cumulative[i + 1] - cumulative[i + 1 - days]) / days
  if (family === 'trend') {
    return [10, 20, 30].flatMap((fast) => [50, 75, 100].map((slow) => ({
      label: `${fast}/${slow} moving averages`,
      exposure: (i: number): 0 | 1 => average(i, fast) > average(i, slow) ? 1 : 0,
    })))
  }
  if (family === 'momentum') {
    return [10, 15, 20, 30, 40, 60, 75, 90, 100].map((days) => ({
      label: `${days}-session momentum`,
      exposure: (i) => closes[i] > closes[i - days] ? 1 : 0,
    }))
  }
  return [15, 25, 40].flatMap((entry) => [5, 10, 14].map((exit) => {
    // Every signal is computed from data available at that close.
    const positions = [0] as (0 | 1)[]
    for (let i = 1; i < bars.length; i++) {
      const prior = positions[i - 1]
      if (i < entry) { positions.push(0); continue }
      const upper = Math.max(...bars.slice(i - entry, i).map((bar) => bar.high))
      const lower = Math.min(...bars.slice(i - exit, i).map((bar) => bar.low))
      positions.push(closes[i] > upper ? 1 : closes[i] < lower ? 0 : prior)
    }
    return { label: `${entry}/${exit} high/low`, exposure: (i: number) => positions[i] }
  }))
}

function simulate(bars: DailyBar[], from: number, end: number, nextExposure: Rule['exposure'], cost: number, state: Simulation) {
  const equity = [state.equity]
  for (let i = from; i < end; i++) {
    const bar = bars[i]
    if (state.invested) state.equity *= bar.open / bars[i - 1].close
    const desired = nextExposure(i - 1)
    if (desired !== state.invested) {
      const fee = state.equity * cost
      state.cost += fee
      state.equity -= fee
      state.switches++
      state.invested = desired
    }
    if (state.invested) state.equity *= bar.close / bar.open
    equity.push(state.equity)
  }
  return equity
}

export function walkForward(bars: DailyBar[], family: RuleFamily, costBps: number) {
  if (bars.length < WARMUP + TRAIN + 20 || !Number.isFinite(costBps) || costBps < 0 || costBps > 500) return null
  const candidates = rules(family, bars)
  const costs = costBps / 10_000
  const state = starting()
  const stressed = starting()
  const baseline = starting()
  const curve = [100]
  const stressCurve = [100]
  const holdCurve = [100]
  const folds = []
  for (let start = WARMUP + TRAIN; start < bars.length; start += TEST) {
    const end = Math.min(start + TEST, bars.length)
    if (end - start < 10) break
    const train = start - TRAIN
    const ranked = candidates.map((rule) => ({
      rule, stats: performance(simulate(bars, train, start, rule.exposure, costs, starting())),
    })).sort((a, b) => {
      const aSharpe = a.stats.sharpe ?? -Infinity
      const bSharpe = b.stats.sharpe ?? -Infinity
      return aSharpe === bSharpe ? b.stats.totalReturn - a.stats.totalReturn : bSharpe - aSharpe
    })
    const chosen = ranked[0]
    const segment = simulate(bars, start, end, chosen.rule.exposure, costs, state)
    curve.push(...segment.slice(1))
    stressCurve.push(...simulate(bars, start, end, chosen.rule.exposure, 2 * costs, stressed).slice(1))
    holdCurve.push(...simulate(bars, start, end, () => 1, costs, baseline).slice(1))
    folds.push({
      trainFrom: bars[train].day, trainTo: bars[start - 1].day,
      testFrom: bars[start].day, testTo: bars[end - 1].day,
      rule: chosen.rule.label, trainSharpe: chosen.stats.sharpe,
      outOfSample: performance(segment).totalReturn,
      baseline: holdCurve[holdCurve.length - 1] / holdCurve[holdCurve.length - segment.length] - 1,
    })
  }
  return {
    folds, curve, stressCurve, holdCurve, switches: state.switches, cost: state.cost,
    strategy: performance(curve), stress: performance(stressCurve), benchmark: performance(holdCurve),
    candidates: candidates.length, sessions: curve.length - 1,
  }
}
