import { useEffect, useRef, useState } from 'react'
import { ColorType, LineStyle, createChart, type SeriesMarker, type Time } from 'lightweight-charts'
import { api, type NseSecurity } from '../../lib/api'
import { MARKET_SOURCE_NAMES, loadHistories } from '../../lib/terminalData'
import { browserPredict, forecast, nextWeekdays, recordText, type Forecast } from '../../lib/forecast'
import { structure } from '../../lib/structure'
import { performance as stats, type DailyBar } from '../../lib/terminalMath'
import { useHistories } from '../../lib/useHistories'
import { usePoll } from '../../lib/usePoll'
import { Change, Choice, Empty, Note, Stats } from './ui'

const plain = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const show = (value: number | null | undefined) => (value == null ? '—' : plain.format(value))
const RANGES = [{ value: 63, label: '3M' }, { value: 126, label: '6M' }, { value: 252, label: '1Y' }, { value: 504, label: '2Y' }]
const AVERAGES = [{ days: 20, token: '--series-1' }, { days: 50, token: '--series-2' }, { days: 200, token: '--series-3' }]

function average(bars: DailyBar[], days: number) {
  let sum = 0
  return bars.flatMap((bar, i) => {
    sum += bar.close - (i >= days ? bars[i - days].close : 0)
    return i >= days - 1 ? [{ time: bar.day, value: sum / days }] : []
  })
}

type Chart = ReturnType<typeof createChart>
type Candles = ReturnType<Chart['addCandlestickSeries']>

// The latest swing labels, breaks of structure and open three-bar gaps over the visible range. Describes the past only.
function drawStructure(chart: Chart, candles: Candles, bars: DailyBar[], range: number, token: (name: string) => string) {
  const found = structure(bars)
  const start = Math.max(0, bars.length - range)
  const line = (color: string, from: number, to: number, value: number, style: LineStyle) => {
    if (bars[from].day === bars[to].day) return
    chart.addLineSeries({ color, lineWidth: 1, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
      .setData([{ time: bars[from].day, value }, { time: bars[to].day, value }])
  }
  const marks: SeriesMarker<Time>[] = []
  // Only the latest few, so a small pane stays readable.
  for (const swing of found.swings.filter((s) => s.index >= start && s.label).slice(-10)) {
    marks.push({ time: bars[swing.index].day, position: swing.high ? 'aboveBar' : 'belowBar', shape: 'circle', size: 0, color: token('--muted'), text: swing.label })
  }
  for (const item of found.breaks.filter((b) => b.index >= start).slice(-4)) {
    line(token('--ink'), item.from, item.index, item.level, LineStyle.Dotted)
    marks.push({ time: bars[item.index].day, position: item.up ? 'aboveBar' : 'belowBar', shape: item.up ? 'arrowUp' : 'arrowDown', color: token('--accent'), text: item.choch ? 'CHoCH' : 'BOS' })
  }
  const open = found.gaps.filter((gap) => gap.state !== 'filled' && gap.index >= start).slice(-6)
  for (const gap of open) {
    line(token('--warn'), gap.index - 2, bars.length - 1, gap.top, LineStyle.Dashed)
    line(token('--warn'), gap.index - 2, bars.length - 1, gap.bottom, LineStyle.Dashed)
  }
  marks.sort((a, b) => String(a.time).localeCompare(String(b.time)))
  candles.setMarkers(marks)
}

const STEPS = 20

interface ModelState { symbol: string; busy?: boolean; result?: Forecast & { from: string; close: number }; error?: string }

/** MODEL – FORECAST: loads five years of daily closes and runs the model in the browser, only when turned on. */
function useForecast(symbol: string, on: boolean) {
  const [state, setState] = useState<ModelState | null>(null)
  useEffect(() => {
    if (!on) return
    let alive = true
    setState({ symbol, busy: true })
    void (async () => {
      try {
        const { histories } = await loadHistories([symbol], '5YD')
        const bars = histories[0]?.bars
        if (!bars?.length) throw new Error(`No long daily history for ${symbol}.`)
        const result = await forecast(bars.map((bar) => bar.close), STEPS, await browserPredict())
        const last = bars[bars.length - 1]
        if (alive) setState({ symbol, result: { ...result, from: last.day, close: last.close } })
      } catch (e) {
        if (alive) setState({ symbol, error: e instanceof Error ? e.message : 'The forecast could not be made.' })
      }
    })()
    return () => { alive = false }
  }, [symbol, on])
  return on && state?.symbol === symbol ? state : null
}

export function PriceChart({ symbol }: { symbol: string }) {
  const state = useHistories(symbol)
  const [range, setRange] = useState(126)
  const [marks, setMarks] = useState(true)
  const [modelOn, setModelOn] = useState(false)
  const model = useForecast(symbol, modelOn)
  const guess = model?.result
  const box = useRef<HTMLDivElement>(null)
  const bars = state?.histories[0]?.bars

  useEffect(() => {
    const element = box.current
    if (!element || !bars?.length) return
    const styles = getComputedStyle(element)
    const token = (name: string) => styles.getPropertyValue(name).trim()
    const chart = createChart(element, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: token('--panel') }, textColor: token('--muted'), fontFamily: styles.fontFamily, fontSize: 12 },
      grid: { vertLines: { visible: false }, horzLines: { color: token('--grid') } },
      timeScale: { borderVisible: false },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.06, bottom: 0.2 } },
      crosshair: { mode: 0 },
      handleScroll: { vertTouchDrag: false },
    })
    const up = token('--up')
    const down = token('--down')
    const candles = chart.addCandlestickSeries({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false })
    candles.setData(bars.map((bar) => ({ time: bar.day, open: bar.open, high: bar.high, low: bar.low, close: bar.close })))
    if (marks) drawStructure(chart, candles, bars, range, token)
    if (bars.some((bar) => bar.volume > 0)) {
      const volume = chart.addHistogramSeries({ priceScaleId: 'volume', priceFormat: { type: 'volume' }, color: token('--line'), priceLineVisible: false, lastValueVisible: false })
      chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } })
      volume.setData(bars.map((bar) => ({ time: bar.day, value: bar.volume })))
    }
    for (const { days, token: name } of AVERAGES) {
      chart.addLineSeries({ color: token(name), lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
        .setData(average(bars, days))
    }
    let ahead = 2
    if (guess) {
      // Drawn after the last candle: the model's line dashed, the range of its past misses dotted. No green or red.
      const days = nextWeekdays(guess.from, guess.middle.length)
      const from = { time: guess.from, value: guess.close }
      const draw = (values: number[], style: LineStyle, color: string, width: 1 | 2) =>
        chart.addLineSeries({ color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
          .setData([from, ...values.map((value, i) => ({ time: days[i], value }))])
      draw(guess.high, LineStyle.Dotted, token('--muted'), 1)
      draw(guess.low, LineStyle.Dotted, token('--muted'), 1)
      draw(guess.middle, LineStyle.Dashed, token('--ink'), 2)
      ahead = guess.middle.length + 2
    }
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - range), to: bars.length + ahead })
    return () => chart.remove()
  }, [bars, range, marks, guess])

  if (!state) return <Empty busy>Loading {symbol}…</Empty>
  if (state.error || !bars) return <Empty>{state.error}</Empty>
  const last = bars[bars.length - 1]
  const previous = bars[bars.length - 2]
  const used = bars.slice(-(range + 1)).map((bar) => bar.close)
  const summary = used.length > 2 ? stats(used) : null
  const source = state.histories[0].source
  return (
    <div className="desk-fill">
      <div className="desk-tools">
        <p className="desk-readout">
          <b>{show(last.close)}</b>
          {previous && <Change value={(last.close / previous.close - 1) * 100} />}
        </p>
        <label className="desk-muted flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={marks} onChange={(event) => setMarks(event.target.checked)} />Structure
        </label>
        <label className="desk-muted flex items-center gap-1.5 text-xs" title="A small open model (IBM Granite TTM-r2) guesses the next 20 trading days from the last 512 closes. It runs in your browser. Often wrong; never advice.">
          <input type="checkbox" checked={modelOn} onChange={(event) => setModelOn(event.target.checked)} />MODEL – FORECAST
        </label>
        <Choice label="Chart range" value={range} options={RANGES} onChange={setRange} />
      </div>
      <ul className="desk-legend">
        {AVERAGES.map(({ days, token }) => (
          <li key={days}><svg width="16" height="8" aria-hidden><line x1="0" x2="16" y1="4" y2="4" stroke={`var(${token})`} strokeWidth="2" /></svg>{days}-day average</li>
        ))}
        {marks && <li title="Swing highs and lows (HH, HL, LH, LL), closes past the last swing (BOS with the trend, CHoCH against it) and three-bar gaps still open">HH/HL swings, BOS/CHoCH, open gaps</li>}
        {guess && <li><svg width="16" height="8" aria-hidden><line x1="0" x2="16" y1="4" y2="4" stroke="var(--ink)" strokeWidth="2" strokeDasharray="4 3" /></svg>Model’s guess, with the range of its past misses (dotted)</li>}
      </ul>
      {model?.busy && <p className="desk-note" role="status">Running the forecast model in your browser…</p>}
      {model?.error && <p className="desk-note" role="alert">{model.error}</p>}
      {guess && (
        <p className="desk-note"><b>A model’s guess from past prices — often wrong. Practice only, not advice.</b> {recordText(guess.record, guess.middle.length)}</p>
      )}
      <div ref={box} className="min-h-[180px] flex-1" role="img" aria-label={`${symbol} daily candles, last close ${show(last.close)}`} />
      {summary && (
        <Stats items={[
          ['Return', <Change value={summary.totalReturn * 100} digits={1} />],
          ['Annual volatility', `${(summary.annualVol * 100).toFixed(1)}%`],
          ['Max drawdown', `${(summary.maxDrawdown * 100).toFixed(1)}%`],
          ['Sharpe, zero rate', summary.sharpe === null ? '—' : summary.sharpe.toFixed(2), 'Past return per unit of risk, assuming a 0% risk-free rate'],
        ]} />
      )}
      <Note>Completed sessions through {last.day}{source ? ` from ${MARKET_SOURCE_NAMES[source]}` : ''}. Returns exclude reinvested dividends.{marks ? ' Structure marks describe what price already did; a swing is only known two bars later.' : ''}</Note>
    </div>
  )
}

export function Snapshot({ symbol }: { symbol: string }) {
  if (!symbol.endsWith('.NS')) return <Empty>DES covers NSE stocks. Try RELIANCE DES, or use GP for {symbol}.</Empty>
  return <NseSnapshot key={symbol} symbol={symbol} />
}

function NseSnapshot({ symbol }: { symbol: string }) {
  const { data, error } = usePoll<NseSecurity>(() => api.nseSecurity(symbol), 60_000, [symbol])
  if (!data) return error ? <Empty>{error}</Empty> : <Empty busy>Loading {symbol} from NSE…</Empty>
  const { quote, actions } = data
  if (!quote && !actions?.length) return <Empty>NSE has no quote for {data.symbol}. Check the ticker.</Empty>
  const adjusted = actions?.filter((action) => action.factor !== 1) ?? []
  const range = quote && quote.low52 !== null && quote.high52 !== null && quote.high52 > quote.low52
    ? { low: quote.low52, high: quote.high52, at: Math.max(0, Math.min(100, (quote.last - quote.low52) / (quote.high52 - quote.low52) * 100)) }
    : null

  return (
    <div className="desk-body">
      {quote ? (
        <>
          <p className="desk-readout desk-quote"><b>₹{show(quote.last)}</b><Change value={quote.changePct} /><span className="desk-muted">{quote.series ?? ''}</span></p>
          {range && (
            <section aria-label={`52-week range ${show(range.low)} to ${show(range.high)}`}>
              <div className="desk-row"><span>{show(range.low)}</span><span className="desk-muted">52-week range</span><span>{show(range.high)}</span></div>
              <div className="desk-range" aria-hidden><i style={{ left: `${range.at}%` }} /></div>
            </section>
          )}
          <Stats items={[
            ['Open', show(quote.open)], ['High', show(quote.high)], ['Low', show(quote.low)], ['Previous close', show(quote.prevClose)],
            ['Volume', show(quote.volume)], ['Value traded', quote.valueCrore === null ? '—' : `₹${plain.format(quote.valueCrore)} Cr`],
            ['30-day change', <Change value={quote.change30} />], ['Quote time, IST', quote.asOf?.slice(5, 16) ?? '—'],
          ]} />
        </>
      ) : <Note>The NSE quote is unavailable right now.</Note>}

      <section>
        <h3>Corporate actions, past 5 years</h3>
        {!!adjusted.length && (
          <p className="desk-callout">
            <b>Raw NSE prices break on {adjusted[0].exDate}.</b> {adjusted[0].purpose} has a price factor of {adjusted[0].factor}. Adjust earlier raw prices before comparing them with today’s.
          </p>
        )}
        {actions === null ? <Note>Corporate actions could not be loaded, so a split or bonus may be missing here.</Note>
          : actions.length === 0 ? <Note>NSE reports no corporate actions in this period.</Note>
            : (
              <table className="desk-table">
                <thead><tr><th scope="col">Ex-date</th><th scope="col" className="desk-wrap">Event</th><th scope="col">Factor</th></tr></thead>
                <tbody>{actions.slice(0, 12).map((action) => (
                  <tr key={`${action.exDate}${action.purpose}`}><th scope="row">{action.exDate}</th><td className="desk-wrap">{action.purpose}</td><td>{action.factor === 1 ? '—' : action.factor}</td></tr>
                ))}</tbody>
              </table>
            )}
      </section>
      <Note>Source: NSE India, 1 to 3 minutes behind. For learning and information only.</Note>
    </div>
  )
}
