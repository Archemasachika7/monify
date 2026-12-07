// The main chart while the forecast is on: daily closes (or USD/INR reference rates), then the simulated future.
// History is drawn by Lightweight Charts. The median, range and "Last observation" marker are an SVG
// layer on top, placed with the chart's own coordinates, so they can be revealed left to right once.
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { createChart, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts'
import { dayLabel, perUsd, type ChartForecast, type DailySeries } from '../../lib/chartForecast'

const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
const SHOWN = 66 // about three months of weekdays to the left of the forecast, so the future has room

interface Overlay { width: number; height: number; median: string; band: string | null; markerX: number }
interface Tip { x: number; y: number; day: string; future: boolean; value: number; low?: number; high?: number }

export function ForecastChart({ series, result, height = 340, format = perUsd, pastLabel = 'Reference' }: {
  series: DailySeries; result: ChartForecast | null; height?: number
  /** How prices are written in the tooltip. */
  format?: (value: number) => string
  /** The tooltip's word for a past value: "Reference" for USD/INR, "Close" for a stock. */
  pastLabel?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const still = useReducedMotion()

  useEffect(() => {
    const el = box.current
    if (!el || !series.points.length) return
    let chart: IChartApi | null = null
    let cleanup = () => {}
    const build = () => {
      cleanup()
      chart?.remove()
      setOverlay(null)
      const c = createChart(el, {
        autoSize: true,
        layout: { background: { color: css('--panel') }, textColor: css('--muted'), fontFamily: '"IBM Plex Mono", ui-monospace, monospace', fontSize: 11 },
        grid: { vertLines: { visible: false }, horzLines: { color: css('--sunk') } },
        timeScale: { borderVisible: false, rightOffset: 2 },
        rightPriceScale: { borderVisible: false },
        crosshair: { mode: 0 },
        handleScroll: { vertTouchDrag: false },
      })
      chart = c
      const shown = series.points.slice(-SHOWN)
      const history = c.addLineSeries({ color: css('--ink'), lineWidth: 2, priceLineVisible: false, lastValueVisible: false })
      history.setData(shown.map((p) => ({ time: p.day as Time, value: p.close })))

      // The future: invisible series keep the time axis, price scale and crosshair right; SVG draws them.
      const hidden = { lineVisible: false, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const
      let median: ISeriesApi<'Line'> | null = null, low: ISeriesApi<'Line'> | null = null, high: ISeriesApi<'Line'> | null = null
      if (result) {
        const start = { time: result.from.day as Time, value: result.from.close }
        median = c.addLineSeries({ ...hidden, crosshairMarkerVisible: true, crosshairMarkerBackgroundColor: css('--signal') || '#dfe650' })
        median.setData([start, ...result.days.map((day, i) => ({ time: day as Time, value: result.middle[i] }))])
        if (result.low && result.high) {
          low = c.addLineSeries(hidden); high = c.addLineSeries(hidden)
          low.setData([start, ...result.days.map((day, i) => ({ time: day as Time, value: result.low![i] }))])
          high.setData([start, ...result.days.map((day, i) => ({ time: day as Time, value: result.high![i] }))])
        }
      }
      c.timeScale().fitContent()

      const place = () => {
        if (!result || !median) return setOverlay(null)
        const ts = c.timeScale()
        const days = [result.from.day, ...result.days]
        const xy = (values: number[], s: ISeriesApi<'Line'>) => days.map((day, i) => [ts.timeToCoordinate(day as Time), s.priceToCoordinate(values[i])] as const)
        const m = xy([result.from.close, ...result.middle], median)
        if (m.some(([x, y]) => x === null || y === null)) return setOverlay(null)
        const path = (pts: readonly (readonly [number | null, number | null])[]) => pts.map(([x, y]) => `${x!.toFixed(1)},${y!.toFixed(1)}`).join(' ')
        let band: string | null = null
        if (low && high && result.low && result.high) {
          const lo = xy([result.from.close, ...result.low], low), hi = xy([result.from.close, ...result.high], high)
          if (![...lo, ...hi].some(([x, y]) => x === null || y === null)) band = `${path(hi)} ${path([...lo].reverse())}`
        }
        setOverlay({ width: el.clientWidth, height: el.clientHeight, median: path(m), band, markerX: m[0][0]! })
      }
      place()
      const frame = () => requestAnimationFrame(place)
      c.timeScale().subscribeVisibleLogicalRangeChange(frame)
      const resize = new ResizeObserver(frame)
      resize.observe(el)

      const move: Parameters<IChartApi['subscribeCrosshairMove']>[0] = (param) => {
        if (!param.point || param.time === undefined) return setTip(null)
        const day = typeof param.time === 'string' ? param.time : ''
        const i = result ? result.days.indexOf(day) : -1
        if (i >= 0 && result) {
          setTip({ x: param.point.x, y: param.point.y, day, future: true, value: result.middle[i], low: result.low?.[i], high: result.high?.[i] })
        } else {
          const point = shown.find((p) => p.day === day)
          setTip(point ? { x: param.point.x, y: param.point.y, day, future: false, value: point.close } : null)
        }
      }
      c.subscribeCrosshairMove(move)
      cleanup = () => { resize.disconnect(); c.unsubscribeCrosshairMove(move); c.timeScale().unsubscribeVisibleLogicalRangeChange(frame) }
    }
    build()
    window.addEventListener('themechange', build)
    return () => { window.removeEventListener('themechange', build); cleanup(); chart?.remove() }
  }, [series, result])

  return (
    <div className="relative w-full" style={{ height }}>
      <div ref={box} className="absolute inset-0" />
      {overlay && result && <>
        <svg aria-hidden className="forecast-layer pointer-events-none absolute inset-0 z-[3]" width={overlay.width} height={overlay.height}>
          <line x1={overlay.markerX} x2={overlay.markerX} y1={8} y2={overlay.height - 28} className="forecast-marker" />
          <text x={overlay.markerX - 6} y={20} textAnchor="end" className="forecast-marker-label">Last observation</text>
        </svg>
        {/* Its own box, so the reveal's clip is measured against the whole chart. A new key replays it once per result. */}
        <svg key={result.key} aria-hidden className={`forecast-layer forecast-future pointer-events-none absolute inset-0 z-[3] ${still ? '' : 'forecast-reveal'}`}
          width={overlay.width} height={overlay.height} style={{ ['--from' as string]: `${((overlay.markerX / overlay.width) * 100).toFixed(2)}%` }}>
          {overlay.band && <polygon points={overlay.band} className="forecast-band" />}
          <polyline points={overlay.median} className="forecast-median" />
        </svg>
      </>}
      {tip && (
        <div className="forecast-tip pointer-events-none absolute z-10" role="presentation"
          style={{ left: Math.max(4, Math.min(tip.x + 12, (overlay?.width ?? 320) - 190)), top: Math.max(tip.y - 64, 4) }}>
          <b>{dayLabel(tip.day)}{tip.future ? ' (approx.)' : ''}</b>
          {tip.future ? <>
            <span>Median {format(tip.value)}</span>
            {tip.low !== undefined && tip.high !== undefined ? <span>Range {format(tip.low)}–{format(tip.high)}</span> : <span>Range unavailable</span>}
          </> : <span>{pastLabel} {format(tip.value)}</span>}
        </div>
      )}
    </div>
  )
}
