import type { Bar, Pane, Report } from './types'

export const ccy = (r: Report) => (r.market === 'IN' ? '₹' : '$')
const locale = (r: Report) => (r.market === 'IN' ? 'en-IN' : 'en-US')

export function money(r: Report, v: number, digits = 2) {
  return `${ccy(r)}${v.toLocaleString(locale(r), { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

export function compact(r: Report, v: number) {
  if (r.market === 'IN') {
    if (v >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`
    if (v >= 1e5) return `${(v / 1e5).toFixed(2)} L`
  } else {
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`
  }
  return v.toLocaleString(locale(r))
}

export const signed = (v: number, digits = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`

export function exchange(r: Report) {
  if (r.market === 'IN') return r.kind === 'index' ? 'NSE INDEX' : 'NSE'
  return r.kind === 'index' ? 'US INDEX' : 'US'
}

// Day change: last close vs the previous daily close.
export function dayChange(r: Report) {
  const bars = r.chart?.daily.bars ?? []
  const prev = bars.length > 1 ? bars[bars.length - 2].close : r.last_close
  const abs = r.last_close - prev
  return { abs, pct: prev ? (abs / prev) * 100 : 0, prev }
}

export function todayBar(r: Report): Bar | undefined {
  const bars = r.chart?.daily.bars
  return bars?.[bars.length - 1]
}

export function yearRange(r: Report) {
  const bars = (r.chart?.daily.bars ?? []).slice(-252)
  if (!bars.length) return null
  return { low: Math.min(...bars.map((b) => b.low)), high: Math.max(...bars.map((b) => b.high)) }
}

// Keep the last n bars, and only the lines/markers inside that window.
export function slicePane(p: Pane, n: number): Pane {
  if (p.bars.length <= n) return p
  const bars = p.bars.slice(-n)
  const t0 = bars[0].time
  const inWin = (t: string | number) => (typeof t === typeof t0 ? t >= t0 : true)
  return {
    ...p,
    bars,
    lines: Object.fromEntries(Object.entries(p.lines).map(([k, pts]) => [k, pts.filter((x) => inWin(x.time))])),
    markers: p.markers.filter((m) => inWin(m.time)),
  }
}

export const upDown = (v: number) => (v >= 0 ? 'text-up' : 'text-down')
