import { useEffect, useRef } from 'react'
import { createChart, type IChartApi, type ISeriesApi, type UTCTimestamp, LineStyle } from 'lightweight-charts'
import type { Bar } from '../../lib/api'

const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
// lightweight-charts renders UTC; shift to the viewer's local clock.
const local = (t: number) => (t - new Date().getTimezoneOffset() * 60) as UTCTimestamp

export interface PriceLine { price: number; label: string; kind: 'buy' | 'sell' | 'avg' }

export function LiveChart({ bars, mode = 'line', intraday = false, lines = [], height = 340 }: {
  bars: Bar[]; mode?: 'line' | 'candle'; intraday?: boolean; lines?: PriceLine[]; height?: number
}) {
  const el = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!el.current || !bars.length) return
    let chart: IChartApi | null = null
    const build = () => {
      chart?.remove()
      chart = createChart(el.current!, {
        autoSize: true,
        layout: { background: { color: css('--panel') }, textColor: css('--muted'), fontFamily: '"IBM Plex Sans Condensed", system-ui, sans-serif', fontSize: 11 },
        grid: { vertLines: { visible: false }, horzLines: { color: css('--sunk') } },
        timeScale: { timeVisible: intraday, borderVisible: false },
        rightPriceScale: { borderVisible: false },
        crosshair: { mode: 0 },
        handleScroll: { vertTouchDrag: false },
      })
      const rising = bars[bars.length - 1].close >= bars[0].close
      let main: ISeriesApi<'Line'> | ISeriesApi<'Candlestick'>
      if (mode === 'line') {
        const s = chart.addLineSeries({ color: css(rising ? '--up' : '--down'), lineWidth: 2, priceLineVisible: false })
        s.setData(bars.map((b) => ({ time: local(b.time), value: b.close })))
        main = s
      } else {
        const s = chart.addCandlestickSeries({ upColor: css('--up'), downColor: css('--down'), wickUpColor: css('--up'), wickDownColor: css('--down'), borderVisible: false })
        s.setData(bars.map((b) => ({ time: local(b.time), open: b.open, high: b.high, low: b.low, close: b.close })))
        main = s
      }
      if (bars.some((b) => b.volume)) {
        const v = chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, color: css('--line') })
        chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } })
        v.setData(bars.map((b) => ({ time: local(b.time), value: b.volume })))
      }
      const color = { buy: css('--accent'), sell: css('--down'), avg: css('--warn') }
      lines.forEach((l) => main.createPriceLine({ price: l.price, color: color[l.kind], lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.label }))
      chart.timeScale().fitContent()
    }
    build()
    window.addEventListener('themechange', build)
    return () => { window.removeEventListener('themechange', build); chart?.remove() }
  }, [bars, mode, intraday, lines])

  return <div ref={el} style={{ height }} className="w-full" />
}
