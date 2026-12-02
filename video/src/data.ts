// Everything here is made up. The film must never use a real company's prices.

/** The same practice prices as the landing page preview. */
export const CLOSES = [
  95.2, 96.8, 95.7, 98.1, 97.6, 97.9, 96.4, 100.6, 99.1, 101.8, 102.6, 100.1,
  98.2, 101.7, 103.6, 102.9, 105.3, 106.6, 104.9, 108.4, 107.8, 111.1, 110.0, 112.5,
]

export const CANDLES = CLOSES.map((close, i) => {
  const open = i ? CLOSES[i - 1] : 94.6
  return { open, close, high: Math.max(open, close) + 0.5 + (i % 3) * 0.35, low: Math.min(open, close) - 0.4 - (i % 4) * 0.3 }
})

/** The tested idea does worse than buy and hold. Finding that out before trading is the point of the scene. */
export const IDEA = [
  100, 100.8, 102.2, 103.4, 102.9, 104.1, 105.6, 106.9, 106.1, 107.8, 105.0, 101.2, 97.6,
  94.3, 92.8, 94.1, 96.7, 98.2, 99.9, 101.4, 102.8, 102.1, 103.0, 103.6, 102.9, 104.3,
]
export const HOLD = [
  100, 101.2, 102.6, 102.1, 103.9, 105.2, 104.6, 106.4, 108.1, 109.0, 107.2, 104.8, 102.1,
  100.4, 98.9, 99.6, 101.5, 103.1, 102.6, 104.9, 106.8, 108.2, 107.5, 108.4, 109.1, 109.6,
]

/** Worked out from the numbers above, so the film cannot show figures that do not match its chart. */
export function summary(values: number[]) {
  let peak = 0
  let peakAt = 0
  let worst = { drop: 0, from: 0, to: 0 }
  values.forEach((value, i) => {
    if (value > peak) { peak = value; peakAt = i }
    const drop = 1 - value / peak
    if (drop > worst.drop) worst = { drop, from: peakAt, to: i }
  })
  return { total: values[values.length - 1] / values[0] - 1, ...worst }
}

/** Made-up yearly volatility, in percent, for each number of days. */
export const CONE = [
  { days: 10, min: 12, q25: 21, median: 27, q75: 35, max: 48, now: 31 },
  { days: 20, min: 14, q25: 22, median: 27, q75: 33, max: 43, now: 38 },
  { days: 40, min: 16, q25: 23, median: 27, q75: 32, max: 38, now: 34 },
  { days: 60, min: 18, q25: 23, median: 27, q75: 31, max: 35, now: 31 },
  { days: 90, min: 19, q25: 24, median: 27, q75: 30, max: 33, now: 29 },
  { days: 120, min: 20, q25: 24, median: 27, q75: 29, max: 31, now: 28 },
]
