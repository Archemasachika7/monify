// Pure quant models for the Desk. No React, no fetch: everything here is covered by tests/quant.test.ts.
import { align, covariance, mean, stdev, type DailyBar, type History } from './terminalMath'

const YEAR = 252

// ── basics ──

export const logReturns = (bars: DailyBar[]) => bars.slice(1).map((bar, i) => Math.log(bar.close / bars[i].close))

/** Linear-interpolated quantile of an ascending array. */
export function quantile(sorted: ArrayLike<number>, p: number) {
  const at = (sorted.length - 1) * p
  const low = Math.floor(at)
  const high = Math.ceil(at)
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low)
}

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, absolute error below 1e-7). */
export function normCdf(x: number) {
  const z = Math.abs(x) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * z)
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
  const erf = 1 - poly * Math.exp(-z * z)
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2
}

const normPdf = (x: number) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI)

/** Small seeded generator, so the same inputs always redraw the same simulation. */
export function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ── volatility ──

export type VolModel = 'closeToClose' | 'parkinson' | 'garmanKlass' | 'rogersSatchell' | 'yangZhang' | 'ewma'
export const VOL_MODELS: { id: VolModel; label: string; note: string }[] = [
  { id: 'yangZhang', label: 'Yang-Zhang', note: 'Overnight gaps and intraday range' },
  { id: 'closeToClose', label: 'Close to close', note: 'Standard deviation of daily returns' },
  { id: 'ewma', label: 'EWMA (0.94)', note: 'Recent days count more' },
  { id: 'garmanKlass', label: 'Garman-Klass', note: 'Open, high, low and close; no gaps' },
  { id: 'rogersSatchell', label: 'Rogers-Satchell', note: 'Intraday range, allows for trend' },
  { id: 'parkinson', label: 'Parkinson', note: 'High-low range; no gaps' },
]

/** Annualized volatility of the last `window` sessions. Needs window + 1 bars. */
export function volatility(bars: DailyBar[], window: number, model: VolModel): number | null {
  if (window < 2 || bars.length < window + 1) return null
  const used = bars.slice(-window)
  const closes = bars.slice(-(window + 1))
  const annual = (variance: number) => Math.sqrt(Math.max(0, variance) * YEAR)
  if (model === 'closeToClose') return annual(stdev(logReturns(closes)) ** 2)
  if (model === 'ewma') {
    // Seed with the first squared return, then decay. Zero daily mean is the usual convention.
    const changes = logReturns(closes)
    return annual(changes.slice(1).reduce((v, r) => 0.94 * v + 0.06 * r * r, changes[0] ** 2))
  }
  if (model === 'parkinson') return annual(mean(used.map((b) => Math.log(b.high / b.low) ** 2)) / (4 * Math.LN2))
  if (model === 'garmanKlass') {
    return annual(mean(used.map((b) => 0.5 * Math.log(b.high / b.low) ** 2 - (2 * Math.LN2 - 1) * Math.log(b.close / b.open) ** 2)))
  }
  const rogersSatchell = mean(used.map((b) =>
    Math.log(b.high / b.close) * Math.log(b.high / b.open) + Math.log(b.low / b.close) * Math.log(b.low / b.open)))
  if (model === 'rogersSatchell') return annual(rogersSatchell)
  const overnight = used.map((b, i) => Math.log(b.open / closes[i].close))
  const session = used.map((b) => Math.log(b.close / b.open))
  const k = 0.34 / (1.34 + (window + 1) / (window - 1))
  return annual(stdev(overnight) ** 2 + k * stdev(session) ** 2 + (1 - k) * rogersSatchell)
}

export function rollingVol(bars: DailyBar[], window: number, model: VolModel) {
  const out: { day: string; value: number }[] = []
  for (let end = window + 1; end <= bars.length; end++) {
    const value = volatility(bars.slice(end - window - 1, end), window, model)
    if (value !== null) out.push({ day: bars[end - 1].day, value })
  }
  return out
}

/** Where today's volatility sits against its own history, for several window lengths. */
export function volCone(bars: DailyBar[], windows = [10, 20, 40, 60, 90, 120], model: VolModel = 'yangZhang') {
  return windows.flatMap((window) => {
    const history = rollingVol(bars, window, model).map((point) => point.value)
    if (history.length < 20) return []
    const now = history[history.length - 1]
    const sorted = [...history].sort((a, b) => a - b)
    return [{
      window, now, min: sorted[0], q25: quantile(sorted, 0.25), median: quantile(sorted, 0.5),
      q75: quantile(sorted, 0.75), max: sorted[sorted.length - 1],
      percentile: sorted.filter((value) => value < now).length / sorted.length,
    }]
  })
}

// ── return distribution and VaR backtest ──

export function distribution(returns: number[], binCount = 31) {
  const n = returns.length
  if (n < 60) return null
  const mu = mean(returns)
  const m2 = mean(returns.map((r) => (r - mu) ** 2))
  if (m2 < 1e-14) return null
  const skew = mean(returns.map((r) => (r - mu) ** 3)) / m2 ** 1.5
  const excessKurtosis = mean(returns.map((r) => (r - mu) ** 4)) / m2 ** 2 - 3
  const sigma = stdev(returns)
  const sorted = [...returns].sort((a, b) => a - b)
  const reach = Math.max(Math.abs(sorted[0] - mu), Math.abs(sorted[n - 1] - mu)) * 1.0001
  const low = mu - reach
  const width = (2 * reach) / binCount
  const bins = Array.from({ length: binCount }, (_, i) => {
    const from = low + i * width
    return { from, to: from + width, count: 0, normal: n * (normCdf((from + width - mu) / sigma) - normCdf((from - mu) / sigma)) }
  })
  for (const r of returns) bins[Math.min(binCount - 1, Math.floor((r - low) / width))].count++
  const beyond3 = returns.filter((r) => Math.abs(r - mu) > 3 * sigma).length
  return { n, mean: mu, sigma, skew, excessKurtosis, bins, beyond3, normalBeyond3: n * 2 * (1 - normCdf(3)), worst: sorted[0], best: sorted[n - 1] }
}

/**
 * Forecast each day's 95% VaR from the previous `lookback` returns only, then count real breaches.
 * Kupiec's test asks whether that count is plausible for a correct model.
 */
export function backtestVar(returns: number[], days: string[], lookback = 250, level = 0.05) {
  if (returns.length !== days.length || returns.length < lookback + 60) return null
  const points = []
  for (let i = lookback; i < returns.length; i++) {
    const limit = quantile([...returns.slice(i - lookback, i)].sort((a, b) => a - b), level)
    points.push({ day: days[i], actual: returns[i], limit, breach: returns[i] < limit })
  }
  const n = points.length
  const breaches = points.filter((point) => point.breach).length
  return { points, n, breaches, expected: n * level, pValue: kupiec(n, breaches, level) }
}

export function kupiec(n: number, breaches: number, level: number) {
  const rate = breaches / n
  const likelihood = (p: number) =>
    (breaches ? breaches * Math.log(p) : 0) + (n - breaches ? (n - breaches) * Math.log(1 - p) : 0)
  const ratio = Math.max(0, -2 * (likelihood(level) - likelihood(rate)))
  return 2 * (1 - normCdf(Math.sqrt(ratio))) // chi-squared with one degree of freedom
}

// ── block-bootstrap scenarios ──

/**
 * Stationary bootstrap (Politis-Romano). It resamples runs of real days, averaging `blockLength`,
 * which keeps fat tails and some volatility clustering that a Gaussian simulation would lose.
 */
export function bootstrapPaths(returns: number[], options: {
  horizon: number; paths?: number; blockLength?: number; keepDrift?: boolean; seed?: number
}) {
  const { horizon, paths = 4000, blockLength = 10, keepDrift = false, seed = 7 } = options
  if (returns.length < 100 || horizon < 1) return null
  const drift = keepDrift ? 0 : mean(returns)
  const pool = Float64Array.from(returns, (r) => r - drift)
  const random = seededRandom(seed)
  const levels = Array.from({ length: horizon }, () => new Float64Array(paths))
  const drawdowns = new Float64Array(paths)
  for (let path = 0; path < paths; path++) {
    let index = Math.floor(random() * pool.length)
    let total = 0
    let peak = 0
    let worst = 0
    for (let step = 0; step < horizon; step++) {
      if (step > 0) index = random() < 1 / blockLength ? Math.floor(random() * pool.length) : (index + 1) % pool.length
      total += pool[index]
      peak = Math.max(peak, total)
      worst = Math.max(worst, 1 - Math.exp(total - peak))
      levels[step][path] = Math.exp(total)
    }
    drawdowns[path] = worst
  }
  const bands = [{ p5: 1, p25: 1, p50: 1, p75: 1, p95: 1 }, ...levels.map((level) => {
    const sorted = level.slice().sort()
    return { p5: quantile(sorted, 0.05), p25: quantile(sorted, 0.25), p50: quantile(sorted, 0.5), p75: quantile(sorted, 0.75), p95: quantile(sorted, 0.95) }
  })]
  const end = levels[horizon - 1].slice().sort()
  const tail = end.slice(0, Math.ceil(paths * 0.05))
  const share = (test: (value: number) => boolean, values: Float64Array) => values.reduce((n, v) => n + (test(v) ? 1 : 0), 0) / values.length
  return {
    bands, paths, horizon,
    chanceOfLoss: share((v) => v < 1, end),
    chanceOfDrawdown10: share((v) => v >= 0.1, drawdowns),
    var95: 1 - quantile(end, 0.05),
    shortfall95: 1 - mean(Array.from(tail)),
  }
}

// ── pairs ──

/** Least squares through the normal equations. Returns coefficients and their standard errors. */
export function ols(x: number[][], y: number[]) {
  const n = y.length
  const k = x[0]?.length ?? 0
  if (!k || n <= k) return null
  // Gauss-Jordan on [X'X | I] gives the inverse needed for standard errors.
  const a = Array.from({ length: k }, (_, r) => [
    ...Array.from({ length: k }, (_, c) => x.reduce((sum, row) => sum + row[r] * row[c], 0)),
    ...Array.from({ length: k }, (_, c) => (r === c ? 1 : 0)),
  ])
  for (let col = 0; col < k; col++) {
    let pivot = col
    for (let r = col + 1; r < k; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r
    if (Math.abs(a[pivot][col]) < 1e-14) return null
    ;[a[col], a[pivot]] = [a[pivot], a[col]]
    const scale = a[col][col]
    a[col] = a[col].map((value) => value / scale)
    for (let r = 0; r < k; r++) {
      if (r === col) continue
      const factor = a[r][col]
      a[r] = a[r].map((value, c) => value - factor * a[col][c])
    }
  }
  const inverse = a.map((row) => row.slice(k))
  const xty = Array.from({ length: k }, (_, c) => x.reduce((sum, row, i) => sum + row[c] * y[i], 0))
  const beta = inverse.map((row) => row.reduce((sum, value, c) => sum + value * xty[c], 0))
  const residuals = y.map((value, i) => value - x[i].reduce((sum, v, c) => sum + v * beta[c], 0))
  const variance = residuals.reduce((sum, r) => sum + r * r, 0) / (n - k)
  return { beta, residuals, errors: inverse.map((row, i) => Math.sqrt(Math.max(0, variance * row[i]))) }
}

/** Engle-Granger: regress log prices, then run an ADF(1) test on the spread. */
export function pairAnalysis(left: History, right: History, limit = 504) {
  const { rows, returns } = align([left, right], limit)
  if (rows.length < 120) return null
  const y = rows.map((row) => Math.log(row.readings[0].close))
  const x = rows.map((row) => Math.log(row.readings[1].close))
  const fit = ols(x.map((value) => [1, value]), y)
  if (!fit) return null
  const spread = fit.residuals
  const sigma = stdev(spread)
  if (sigma < 1e-10) return null

  const change = spread.slice(1).map((value, i) => value - spread[i])
  const adf = ols(change.slice(1).map((_, i) => [spread[i + 1], change[i]]), change.slice(1))
  if (!adf || adf.errors[0] === 0) return null
  const tStat = adf.beta[0] / adf.errors[0]
  // MacKinnon (2010) response surface: two variables, constant in the first regression.
  const t = change.length - 1
  const critical = {
    one: -3.9001 - 10.534 / t - 30.03 / t ** 2,
    five: -3.3377 - 5.967 / t - 8.98 / t ** 2,
    ten: -3.0462 - 4.069 / t - 5.73 / t ** 2,
  }
  const reversion = ols(spread.slice(0, -1).map((value) => [value]), change)?.beta[0] ?? 0
  const a = returns.map((row) => row.values[0])
  const b = returns.map((row) => row.values[1])
  const scale = stdev(a) * stdev(b)
  return {
    from: rows[0].day, to: rows[rows.length - 1].day, observations: rows.length,
    hedgeRatio: fit.beta[1], correlation: scale > 0 ? covariance(a, b) / scale : null,
    zScores: spread.map((value, i) => ({ day: rows[i].day, value: value / sigma })),
    tStat, critical,
    verdict: tStat < critical.five ? 'cointegrated' as const : tStat < critical.ten ? 'weak' as const : 'none' as const,
    halfLife: reversion < 0 && reversion > -1 ? -Math.LN2 / Math.log(1 + reversion) : null,
  }
}

// ── correlation ──

/** Daily-return correlations, ordered so that similar assets sit next to each other. */
export function correlationMatrix(histories: History[], limit = 252) {
  if (histories.length < 2) return null
  const { rows, returns } = align(histories, limit)
  if (returns.length < 40) return null
  const series = histories.map((_, i) => returns.map((row) => row.values[i]))
  const sigma = series.map(stdev)
  const matrix = series.map((x, i) => series.map((y, j) =>
    i === j ? 1 : sigma[i] && sigma[j] ? Math.max(-1, Math.min(1, covariance(x, y) / (sigma[i] * sigma[j]))) : 0))

  // Average-linkage clustering; merged groups keep their leaf order.
  let groups = histories.map((_, i) => [i])
  const closeness = (g: number[], h: number[]) => mean(g.flatMap((i) => h.map((j) => matrix[i][j])))
  while (groups.length > 1) {
    let best = { i: 0, j: 1, value: -Infinity }
    groups.forEach((g, i) => groups.slice(i + 1).forEach((h, offset) => {
      const value = closeness(g, h)
      if (value > best.value) best = { i, j: i + 1 + offset, value }
    }))
    const merged = [...groups[best.i], ...groups[best.j]]
    groups = [...groups.filter((_, i) => i !== best.i && i !== best.j), merged]
  }
  const order = groups[0]
  const pairs = matrix.flatMap((row, i) => row.slice(i + 1))
  return {
    symbols: order.map((i) => histories[i].symbol), matrix: order.map((i) => order.map((j) => matrix[i][j])),
    average: mean(pairs), sessions: returns.length, from: rows[0].day, to: rows[rows.length - 1].day,
  }
}

// ── options ──

export interface OptionInput { spot: number; strike: number; days: number; vol: number; rate: number; kind: 'call' | 'put' }

/** European Black-Scholes without dividends. Theta is per calendar day; vega and rho are per percentage point. */
export function blackScholes({ spot, strike, days, vol, rate, kind }: OptionInput) {
  if (![spot, strike, days, vol, rate].every(Number.isFinite) || spot <= 0 || strike <= 0 || days <= 0 || vol <= 0) return null
  const t = days / 365
  const root = Math.sqrt(t)
  const d1 = (Math.log(spot / strike) + (rate + vol * vol / 2) * t) / (vol * root)
  const d2 = d1 - vol * root
  const discounted = strike * Math.exp(-rate * t)
  const sign = kind === 'call' ? 1 : -1
  return {
    price: sign * (spot * normCdf(sign * d1) - discounted * normCdf(sign * d2)),
    delta: sign * normCdf(sign * d1),
    gamma: normPdf(d1) / (spot * vol * root),
    vega: spot * normPdf(d1) * root / 100,
    theta: (-spot * normPdf(d1) * vol / (2 * root) - sign * rate * discounted * normCdf(sign * d2)) / 365,
    rho: sign * discounted * t * normCdf(sign * d2) / 100,
    chanceInMoney: normCdf(sign * d2),
  }
}

/** Solve for the volatility that reproduces a market price. Null when no volatility can. */
export function impliedVol(price: number, input: Omit<OptionInput, 'vol'>) {
  let low = 0.001
  let high = 5
  const at = (vol: number) => blackScholes({ ...input, vol })?.price ?? NaN
  if (!(price > at(low)) || !(price < at(high))) return null
  for (let i = 0; i < 80; i++) {
    const middle = (low + high) / 2
    if (at(middle) < price) low = middle
    else high = middle
  }
  return (low + high) / 2
}

// ── treemap ──

export interface Tile<T> { item: T; x: number; y: number; w: number; h: number }

/** Squarified treemap. Areas are proportional to value; input order does not matter. */
export function treemap<T>(items: T[], value: (item: T) => number, width: number, height: number): Tile<T>[] {
  const sorted = items.filter((item) => value(item) > 0).sort((a, b) => value(b) - value(a))
  const total = sorted.reduce((sum, item) => sum + value(item), 0)
  if (!total || width <= 0 || height <= 0) return []
  const nodes = sorted.map((item) => ({ item, area: value(item) / total * width * height }))
  const tiles: Tile<T>[] = []
  const box = { x: 0, y: 0, w: width, h: height }
  const worst = (row: { area: number }[], side: number) => {
    const sum = row.reduce((s, node) => s + node.area, 0)
    return Math.max(side ** 2 * row[0].area / sum ** 2, sum ** 2 / (side ** 2 * row[row.length - 1].area))
  }
  let start = 0
  while (start < nodes.length) {
    const side = Math.min(box.w, box.h)
    let end = start + 1
    while (end < nodes.length && worst(nodes.slice(start, end + 1), side) <= worst(nodes.slice(start, end), side)) end++
    const row = nodes.slice(start, end)
    const thickness = row.reduce((sum, node) => sum + node.area, 0) / side
    const vertical = box.w >= box.h
    let offset = 0
    for (const { item, area } of row) {
      const length = area / thickness
      tiles.push(vertical
        ? { item, x: box.x, y: box.y + offset, w: thickness, h: length }
        : { item, x: box.x + offset, y: box.y, w: length, h: thickness })
      offset += length
    }
    if (vertical) { box.x += thickness; box.w -= thickness } else { box.y += thickness; box.h -= thickness }
    start = end
  }
  return tiles
}
