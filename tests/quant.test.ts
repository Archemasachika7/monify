import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as q from '../src/lib/quant'
import type { DailyBar, History } from '../src/lib/terminalMath'

const near = (actual: number | null | undefined, expected: number, tolerance: number) =>
  assert.ok(actual != null && Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`)

function gaussian(seed: number) {
  const random = q.seededRandom(seed)
  return () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
}
const day = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)
const flat = (close: number, i: number): DailyBar => ({ time: i + 1, day: day(i), open: close, high: close, low: close, close, volume: 1 })
const history = (symbol: string, closes: number[]): History => ({ symbol, bars: closes.map(flat) })

/** Daily bars from a fine random walk, with an overnight gap. Total variance is known exactly. */
function simulatedBars(days: number, sessionVol: number, gapVol: number, seed: number) {
  const z = gaussian(seed)
  const steps = 400
  let log = Math.log(100)
  return Array.from({ length: days }, (_, i): DailyBar => {
    log += gapVol * z()
    const open = log
    let high = log, low = log
    for (let s = 0; s < steps; s++) {
      log += sessionVol / Math.sqrt(steps) * z()
      high = Math.max(high, log); low = Math.min(low, log)
    }
    return { time: i + 1, day: day(i), open: Math.exp(open), high: Math.exp(high), low: Math.exp(low), close: Math.exp(log), volume: 1 }
  })
}

test('normal CDF matches reference values', () => {
  near(q.normCdf(0), 0.5, 1e-7)
  near(q.normCdf(1.96), 0.9750021, 1e-6)
  near(q.normCdf(-1.645), 0.0499849, 1e-6)
})

test('Black-Scholes matches the textbook example (Hull: S=42 K=40 r=10% vol=20% T=0.5)', () => {
  const base = { spot: 42, strike: 40, days: 182.5, vol: 0.2, rate: 0.1 }
  const call = q.blackScholes({ ...base, kind: 'call' })!
  const put = q.blackScholes({ ...base, kind: 'put' })!
  near(call.price, 4.76, 0.005)
  near(put.price, 0.81, 0.005)
  near(call.price - put.price, 42 - 40 * Math.exp(-0.05), 1e-9) // put-call parity
})

test('Greeks agree with finite differences', () => {
  for (const kind of ['call', 'put'] as const) {
    const base = { spot: 100, strike: 105, days: 45, vol: 0.28, rate: 0.065, kind }
    const g = q.blackScholes(base)!
    const p = (change: Partial<typeof base>) => q.blackScholes({ ...base, ...change })!.price
    near(g.delta, (p({ spot: 100.05 }) - p({ spot: 99.95 })) / 0.1, 1e-4)
    near(g.vega, p({ vol: 0.285 }) - p({ vol: 0.275 }), 1e-4)
    near(g.theta, p({ days: 44.5 }) - p({ days: 45.5 }), 1e-3)
    near(g.rho, p({ rate: 0.07 }) - p({ rate: 0.06 }), 1e-3)
    const d = (spot: number) => q.blackScholes({ ...base, spot })!.delta
    near(g.gamma, (d(100.05) - d(99.95)) / 0.1, 1e-4)
  }
})

test('implied volatility round-trips and rejects impossible prices', () => {
  const input = { spot: 100, strike: 110, days: 60, rate: 0.065, kind: 'call' as const }
  near(q.impliedVol(q.blackScholes({ ...input, vol: 0.37 })!.price, input), 0.37, 1e-5)
  assert.equal(q.impliedVol(150, input), null)
  assert.equal(q.impliedVol(-1, input), null)
  assert.equal(q.impliedVol(NaN, input), null)
})

test('volatility estimators recover known volatility, and gaps separate them', () => {
  const annual = Math.sqrt(252)
  const total = 0.015 * annual
  // Range estimators sit slightly low because a discrete path misses the true high and low.
  const noGap = simulatedBars(1200, 0.015, 0, 11)
  for (const { id } of q.VOL_MODELS.filter((m) => m.id !== 'ewma')) near(q.volatility(noGap, 1100, id), total, 0.02)
  const gap = simulatedBars(1200, 0.012, 0.009, 12) // sqrt(0.012^2 + 0.009^2) = 0.015
  near(q.volatility(gap, 1100, 'yangZhang'), total, 0.02)
  near(q.volatility(gap, 1100, 'closeToClose'), total, 0.02)
  assert.ok(q.volatility(gap, 1100, 'parkinson')! < total * 0.88, 'Parkinson should miss overnight risk')
})

test('volatility needs enough bars; the cone is ordered', () => {
  const bars = simulatedBars(300, 0.012, 0.004, 5)
  assert.equal(q.volatility(bars.slice(0, 20), 20, 'yangZhang'), null)
  assert.notEqual(q.volatility(bars.slice(0, 21), 20, 'yangZhang'), null)
  const cone = q.volCone(bars)
  assert.equal(cone.length, 6)
  for (const c of cone) {
    assert.ok(c.min <= c.q25 && c.q25 <= c.median && c.median <= c.q75 && c.q75 <= c.max)
    assert.ok(c.now >= c.min && c.now <= c.max)
  }
})

test('distribution keeps every return and spots fat tails', () => {
  const z = gaussian(3)
  const normal = Array.from({ length: 5000 }, () => 0.01 * z())
  const n = q.distribution(normal)!
  near(n.skew, 0, 0.1)
  near(n.excessKurtosis, 0, 0.2)
  assert.equal(n.bins.reduce((sum, bin) => sum + bin.count, 0), 5000)
  assert.ok(q.distribution(normal.map((r, i) => (i % 50 ? r : r * 5)))!.excessKurtosis > 3)
  assert.equal(q.distribution(Array(100).fill(0)), null)
})

test('Kupiec accepts the expected count, rejects extremes, and handles zero breaches', () => {
  near(q.kupiec(250, 12.5, 0.05), 1, 1e-3)
  // Zero breaches: LR = -2 * 250 * ln(0.95) = 25.65, so p is about 4e-7.
  assert.ok(q.kupiec(250, 0, 0.05) < 1e-5)
  assert.ok(q.kupiec(250, 30, 0.05) < 0.001)
  assert.ok(q.kupiec(250, 14, 0.05) > 0.5)
})

test('VaR backtest never sees the day it is forecasting', () => {
  const z = gaussian(21)
  const returns = Array.from({ length: 500 }, () => 0.01 * z())
  const days = returns.map((_, i) => day(i))
  const before = q.backtestVar(returns, days)!
  const changed = [...returns]
  changed[400] = -0.5
  const after = q.backtestVar(changed, days)!
  assert.deepEqual(after.points.slice(0, 151).map((p) => p.limit), before.points.slice(0, 151).map((p) => p.limit))
  assert.equal(after.points[150].breach, true)
  assert.equal(q.backtestVar(returns.slice(0, 300), days.slice(0, 300)), null)
})

test('bootstrap is repeatable, ordered, and removes drift unless asked', () => {
  const z = gaussian(8)
  const returns = Array.from({ length: 480 }, () => 0.002 + 0.01 * z())
  const run = (keepDrift: boolean) => q.bootstrapPaths(returns, { horizon: 63, keepDrift })!
  assert.deepEqual(run(false), run(false))
  const neutral = run(false)
  assert.equal(neutral.bands.length, 64)
  for (const b of neutral.bands) assert.ok(b.p5 <= b.p25 && b.p25 <= b.p50 && b.p50 <= b.p75 && b.p75 <= b.p95)
  near(neutral.bands[63].p50, 1, 0.015)
  assert.ok(run(true).bands[63].p50 > 1.08)
  assert.ok(neutral.shortfall95 >= neutral.var95)
})

test('OLS recovers coefficients and rejects singular input', () => {
  const z = gaussian(4)
  const x = Array.from({ length: 500 }, () => [1, z()])
  const fit = q.ols(x, x.map((row) => 2 + 3 * row[1] + 0.1 * z()))!
  near(fit.beta[0], 2, 0.02)
  near(fit.beta[1], 3, 0.02)
  near(fit.errors[1], 0.1 / Math.sqrt(500), 0.001)
  assert.equal(q.ols([[1, 1], [1, 1], [1, 1]], [1, 2, 3]), null)
})

test('pairs: finds a real relationship and its half-life', () => {
  const z = gaussian(31)
  let x = 4, u = 0
  const left: number[] = [], right: number[] = []
  for (let i = 0; i < 504; i++) {
    x += 0.012 * z(); u = 0.85 * u + 0.008 * z()
    right.push(Math.exp(x)); left.push(Math.exp(0.5 + 1.2 * x + u))
  }
  const pair = q.pairAnalysis(history('A', left), history('B', right))!
  near(pair.hedgeRatio, 1.2, 0.08)
  assert.equal(pair.verdict, 'cointegrated')
  near(pair.halfLife, -Math.log(2) / Math.log(0.85), 2)
})

test('pairs: false positives on unrelated walks stay near 5%', () => {
  let found = 0
  const trials = 200
  for (let trial = 0; trial < trials; trial++) {
    const z = gaussian(1000 + trial)
    const walk = () => { let v = 4; return Array.from({ length: 300 }, () => Math.exp(v += 0.012 * z())) }
    if (q.pairAnalysis(history('A', walk()), history('B', walk()))!.verdict === 'cointegrated') found++
  }
  assert.ok(found / trials < 0.1, `${found} of ${trials} unrelated pairs passed`)
})

test('correlation puts related assets side by side', () => {
  const z = gaussian(17)
  const closes = [[100], [100], [100], [100]]
  for (let i = 0; i < 200; i++) {
    const one = z(), two = z()
    ;[one, two, one, two].forEach((factor, j) => closes[j].push(closes[j][i] * Math.exp(0.01 * factor + 0.003 * z())))
  }
  const result = q.correlationMatrix(['A1', 'B1', 'A2', 'B2'].map((s, i) => history(s, closes[i])))!
  const at = (s: string) => result.symbols.indexOf(s)
  assert.equal(Math.abs(at('A1') - at('A2')), 1)
  assert.equal(Math.abs(at('B1') - at('B2')), 1)
  result.matrix.forEach((row, i) => {
    assert.equal(row[i], 1)
    row.forEach((v, j) => near(v, result.matrix[j][i], 1e-12))
  })
})

test('treemap fills the area with proportional tiles that do not overlap', () => {
  const values = [60, 5, 30, 22, 9, 3, 1, 0]
  const tiles = q.treemap(values, (v) => v, 600, 300)
  assert.equal(tiles.length, 7)
  const total = values.reduce((a, b) => a + b)
  for (const t of tiles) {
    near(t.w * t.h, t.item / total * 180000, 1e-6)
    assert.ok(t.x >= -1e-6 && t.y >= -1e-6 && t.x + t.w <= 600 + 1e-6 && t.y + t.h <= 300 + 1e-6)
  }
  tiles.forEach((a, i) => tiles.slice(i + 1).forEach((b) => assert.ok(
    a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6)))
})
