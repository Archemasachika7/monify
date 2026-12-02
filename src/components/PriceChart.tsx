import { useEffect, useRef } from 'react'
import { createChart, type IChartApi, type ISeriesApi, type Time, LineStyle } from 'lightweight-charts'
import type { Pane } from '../lib/types'

const KIND: Record<string, string> = { entry: '--accent', stop: '--down', target: '--up', wall: '--warn', level: '--muted' }
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()

export type ChartMode = 'line' | 'candle'

export function PriceChart({ pane, intraday = false, mode = 'line', showLevels = true, height = 360 }: {
  pane: Pane; intraday?: boolean; mode?: ChartMode; showLevels?: boolean; height?: number
}) {
  const el = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!el.current) return
    let chart: IChartApi | null = null
    const build = () => {
      chart?.remove()
      chart = createChart(el.current!, {
        autoSize: true,
        layout: { background: { color: css('--panel') }, textColor: css('--muted'), fontFamily: '"IBM Plex Sans Condensed", system-ui, sans-serif', fontSize: 11 },
        grid: { vertLines: { visible: false }, horzLines: { color: css('--line') } },
        timeScale: { timeVisible: intraday, borderVisible: false },
        rightPriceScale: { borderVisible: false },
        crosshair: { mode: 0 },
      })
      const bars = pane.bars
      const rising = bars.length > 1 && bars[bars.length - 1].close >= bars[0].close
      let main: ISeriesApi<'Line'> | ISeriesApi<'Candlestick'>
      if (mode === 'line') {
        const s = chart.addLineSeries({ color: css(rising ? '--up' : '--down'), lineWidth: 2, priceLineVisible: false })
        s.setData(bars.map((b) => ({ time: b.time as Time, value: b.close })))
        main = s
      } else {
        const s = chart.addCandlestickSeries({
          upColor: css('--up'), downColor: css('--down'), wickUpColor: css('--up'), wickDownColor: css('--down'), borderVisible: false,
        })
        s.setData(bars.map((b) => ({ ...b, time: b.time as Time })))
        main = s
      }
      if (pane.hasVolume) {
        const vol = chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, color: css('--line') })
        chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } })
        vol.setData(bars.map((b) => ({ time: b.time as Time, value: b.volume })))
      }
      if (mode === 'candle') {
        const lineColors = [css('--accent'), css('--warn'), css('--muted')]
        Object.entries(pane.lines).forEach(([name, pts], i) => {
          chart!.addLineSeries({ color: lineColors[i % 3], lineWidth: 1, title: name, priceLineVisible: false, lastValueVisible: false })
            .setData(pts.map((p) => ({ ...p, time: p.time as Time })))
        })
      }
      if (showLevels) {
        pane.levels.forEach((l) => main.createPriceLine({
          price: l.price, color: css(KIND[l.kind] ?? '--muted'), lineWidth: 1,
          lineStyle: l.kind === 'level' ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: true, title: l.label,
        }))
        main.setMarkers(pane.markers.map((m) => ({ time: m.time as Time, position: 'aboveBar', color: css('--accent'), shape: 'arrowDown', text: m.text })))
      }
      chart.timeScale().fitContent()
    }
    build()
    // Rebuild colours when the theme flips.
    window.addEventListener('themechange', build)
    return () => {
      window.removeEventListener('themechange', build)
      chart?.remove()
    }
  }, [pane, intraday, mode, showLevels])

  return <div ref={el} style={{ height }} className="w-full" />
}
