import type { Bar } from './api'

export const PRACTICE_SYMBOL = 'RELIANCE.NS'

let snapshot: Promise<Bar[]> | undefined

export function practiceCandles() {
  snapshot ??= fetch('/demo/RELIANCE.json').then(async (response) => {
    if (!response.ok) throw new Error('The practice dataset is unavailable.')
    const data = await response.json() as { chart: { daily: { bars: (Omit<Bar, 'time'> & { time: string })[] } } }
    return data.chart.daily.bars.map((bar) => ({ ...bar, time: Date.parse(bar.time) / 1000 }))
  }).catch((error: unknown) => {
    snapshot = undefined
    throw error
  })
  return snapshot
}
