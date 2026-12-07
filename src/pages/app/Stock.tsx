import { motion } from 'motion/react'
import { ArrowLeft, Bookmark, BookmarkCheck, CandlestickChart, LineChart, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type FxSeries, type MarketSource } from '../../lib/api'
import { FORECAST_SYMBOLS, ForecastFail, HORIZONS, chartForecast, dayLabel, perUsd, sameSeries, seriesLoader, type ChartForecast, type Horizon } from '../../lib/chartForecast'
import { browserPredict, recordText } from '../../lib/forecast'
import { ForecastChart } from '../../components/app/ForecastChart'
import { compactNum, exch, fmt, fmtSigned, pct, ticker, tone } from '../../lib/money'
import { DUR, EASE, rise, stagger } from '../../lib/motion'
import { usePoll } from '../../lib/usePoll'
import { LiveChart, type PriceLine } from '../../components/app/LiveChart'
import { OrderPad } from '../../components/app/OrderPad'
import { ForecastButton } from '../../components/app/ForecastButton'
import { RangeBar } from '../../components/RangeBar'
import { toast } from '../../components/app/Toast'
import { SymbolAvatar } from '../../components/app/Spark'

const RANGES = ['1D', '1W', '1M', '6M', '1Y', '5Y'] as const
const SOURCE_NAMES: Record<MarketSource, string> = {
  'angel-one': 'Angel One SmartAPI',
  'alpaca-iex': 'Alpaca · IEX real-time',
  'alpaca-sip': 'Alpaca · Consolidated U.S. feed',
  yahoo: 'Yahoo Finance · May be delayed',
}

export function Stock() {
  const symbol = useParams().symbol?.toUpperCase() ?? ''
  const [range, setRange] = useState<(typeof RANGES)[number]>('1D')
  const [mode, setMode] = useState<'line' | 'candle'>('line')
  const [pad, setPad] = useState<'BUY' | 'SELL' | null>(null)
  const canForecast = FORECAST_SYMBOLS.has(symbol)
  const [showForecast, setShowForecast] = useState(false)
  const [horizon, setHorizon] = useState<Horizon>('1w') // kept for this visit, even when the forecast is hidden
  useEffect(() => setShowForecast(false), [symbol])
  const fc = useFxForecast(canForecast && showForecast, horizon)
  const dailyChart = showForecast && canForecast && !!fc.series

  const q = usePoll(() => api.quotes([symbol]), 8_000, [symbol])
  const ch = usePoll(() => api.chart(symbol, range), range === '1D' ? 30_000 : 300_000, [symbol, range])
  const pf = usePoll(() => api.portfolio(), 20_000)
  const wl = usePoll(() => api.watchlist(), 60_000)
  const od = usePoll(() => api.orders(), 15_000)

  const quote = q.data?.quotes.find((result) => result.symbol === symbol)
  const quoteUnavailable = !quote && !!(q.data || q.error)
  const holding = pf.data?.holdings.find((h) => h.symbol === symbol)
  const cash = pf.data?.funds.find((f) => f.currency === quote?.currency)?.cash ?? 0
  const watched = !!wl.data?.items.some((w) => w.symbol === symbol)
  const openOrders = (od.data?.orders ?? []).filter((o) => o.symbol === symbol && o.status === 'OPEN')
  const tradable = quote && (quote.type === 'EQUITY' || quote.type === 'ETF') && (quote.currency === 'INR' || quote.currency === 'USD')

  const lines = useMemo<PriceLine[]>(() => [
    ...(holding ? [{ price: holding.avg_price, label: 'Your avg', kind: 'avg' as const }] : []),
    ...openOrders.filter((o) => o.limit_price).map((o) => ({ price: o.limit_price!, label: `${o.side} ${o.qty}`, kind: o.side === 'BUY' ? 'buy' as const : 'sell' as const })),
  ], [holding, openOrders])

  const bars = ch.data?.bars ?? []
  const rangeChg = bars.length > 1 ? ((bars[bars.length - 1].close - bars[0].close) / bars[0].close) * 100 : null

  useEffect(() => { document.title = quote ? `${ticker(symbol)} ${fmt(quote.price, quote.currency)} · KellyOS` : 'KellyOS' }, [quote, symbol])

  const toggleWatch = async () => {
    try {
      if (watched) await api.unwatch(symbol); else await api.watch(symbol)
      toast.ok(watched ? 'Removed from watchlist.' : 'Added to watchlist.')
      wl.reload()
    } catch (e) { toast.err((e as Error).message) }
  }

  return (
    <motion.div variants={stagger(4, 0.06)} initial="hidden" animate="show" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        <motion.section variants={rise} className="card">
          <header className="flex flex-wrap items-start gap-4 p-5">
            <Link to="/app" aria-label="Back" className="mt-1 text-muted hover:text-ink lg:hidden"><ArrowLeft size={18} /></Link>
            <span className="max-sm:hidden"><SymbolAvatar symbol={symbol} size={48} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="sm:hidden"><SymbolAvatar symbol={symbol} size={28} /></span>
                <h1 className="truncate text-xl font-bold tracking-tight">{ticker(symbol)}</h1>
                <span className="rounded-md border border-line px-1.5 py-px text-[10px] font-semibold text-muted">{exch(symbol, quote?.exchange)}</span>
                {quote && <span className={`shrink-0 rounded-md px-1.5 py-px text-[10px] font-semibold ${quote.marketOpen ? "bg-accent-soft text-accent" : "bg-sunk text-muted"}`}>{quote.marketOpen ? 'Market open' : 'Market closed'}</span>}
              </div>
              {quote && <p className="truncate text-sm text-muted">{quote.name}</p>}
              {quote ? (
                <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
                  <motion.span key={quote.price} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} transition={{ duration: DUR.slow }}
                    className="num text-3xl font-bold tracking-tight">{fmt(quote.price, quote.currency)}</motion.span>
                  <span className={`num text-sm font-semibold ${tone(quote.change)}`}>{fmtSigned(quote.change, quote.currency)} ({pct(quote.changePct)}) today</span>
                </div>
              ) : quoteUnavailable ? <p className="mt-2 text-sm text-muted">Quote unavailable. <button onClick={q.reload} className="font-semibold text-accent underline">Retry quote</button></p> : <p className="mt-2 text-sm text-muted" role="status">Loading quote…</p>}
              {quote && <p className="mt-1 text-xs text-muted">{quote.source && <>{SOURCE_NAMES[quote.source]} · </>}<time dateTime={new Date(quote.time * 1000).toISOString()}>{new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: quote.currency === 'INR' ? 'Asia/Kolkata' : 'America/New_York', timeZoneName: 'short' }).format(quote.time * 1000)}</time></p>}
              {quote && <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold text-accent">
                <Link to={`/app/desk?symbol=${encodeURIComponent(symbol)}`} className="hover:underline">Open on Desk</Link>
                <Link to={`/app/terminal?tab=compare&symbol=${encodeURIComponent(symbol)}`} className="hover:underline">Compare</Link>
                <Link to={`/app/terminal?tab=lab&symbol=${encodeURIComponent(symbol)}`} className="hover:underline">Test a rule</Link>
                <Link to={`/app/terminal?tab=journal&symbol=${encodeURIComponent(symbol)}`} className="hover:underline">Research notes</Link>
              </div>}
            </div>
            <button onClick={toggleWatch} disabled={!quote && !watched} aria-label={watched ? 'Remove from watchlist' : 'Add to watchlist'}
              className={`grid size-11 place-items-center rounded-md border border-line disabled:opacity-50 ${watched ? 'text-accent' : 'text-muted hover:text-ink'}`}>
              {watched ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
            </button>
          </header>

          <div className="px-1">
            {/* The daily chart replaces the live one only once its rates have arrived. Until then, or if they fail, the live chart stays. */}
            {dailyChart ? <ForecastChart series={fc.series!} result={fc.result ?? null} />
              : bars.length ? <LiveChart bars={bars} mode={mode} intraday={range === '1D' || range === '1W'} lines={lines} />
              : <div className="grid h-[340px] place-items-center text-sm text-muted">{ch.error || ch.data ? 'No chart data.' : 'Loading chart...'}</div>}
          </div>
          {!dailyChart && bars.length > 0 && ch.data?.source && (
            <p className="px-4 pb-2 text-xs text-muted">Chart data · {SOURCE_NAMES[ch.data.source]}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2">
            {showForecast && canForecast ? (
              <div className="flex flex-wrap gap-0.5" role="group" aria-label="Forecast horizon">
                {(Object.keys(HORIZONS) as Horizon[]).map((h) => (
                  <button key={h} aria-pressed={horizon === h} onClick={() => setHorizon(h)}
                    className={`min-h-11 rounded-md px-3 text-xs font-semibold ${horizon === h ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'}`}>
                    {h === '1w' ? '1 week' : '1 month'}
                  </button>
                ))}
                {!fc.series && !fc.fail && <span role="status" className="self-center px-2 text-xs text-muted">Loading daily USD/INR rates…</span>}
              </div>
            ) : <>
            <div className="flex flex-wrap gap-0.5" role="group" aria-label="Chart range">
              {RANGES.map((r) => (
                <button key={r} aria-pressed={range === r} onClick={() => setRange(r)} className="relative min-h-11 min-w-10 rounded-md px-2 text-xs font-semibold text-muted hover:text-ink">
                  {range === r && <motion.span layoutId="srange" className="absolute inset-0 rounded-md bg-accent-soft" transition={{ duration: DUR.standard, ease: EASE }} />}
                  <span className={`relative ${range === r ? 'text-accent' : ''}`}>{r}</span>
                </button>
              ))}
            </div>
            {rangeChg !== null && <span className={`num text-xs font-medium ${tone(rangeChg)}`}>{pct(rangeChg)} in {range}</span>}
            </>}
            <div className="ml-auto flex flex-wrap items-center gap-2">
            {canForecast && (
              <button aria-pressed={showForecast} onClick={() => setShowForecast((on) => !on)}
                className={`flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold ${showForecast ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink'}`}>
                <Sparkles size={14} aria-hidden />{showForecast ? 'Hide forecast' : 'Show forecast'}
              </button>
            )}
            {!(showForecast && canForecast) && <div className="flex rounded-md border border-line p-0.5">
              {([['line', LineChart], ['candle', CandlestickChart]] as const).map(([m, Icon]) => (
                <button key={m} onClick={() => setMode(m)} aria-label={`${m} chart`} aria-pressed={mode === m}
                  className={`grid size-10 place-items-center rounded ${mode === m ? 'bg-sunk text-ink' : 'text-muted hover:text-ink'}`}><Icon size={15} /></button>
              ))}
            </div>}
            </div>
          </div>
          {showForecast && canForecast && <ForecastSummary fc={fc} horizon={horizon} />}
        </motion.section>

        {quote && !canForecast && <motion.div variants={rise}><ForecastButton symbol={symbol} currency={quote.currency} /></motion.div>}

        {quote && (
          <motion.section variants={rise} className="space-y-5 card p-4">
            <h2 className="text-sm font-semibold">Performance</h2>
            {quote.dayLow != null && quote.dayHigh != null && <RangeBar label="Today's" low={quote.dayLow} high={quote.dayHigh} value={quote.price} fmt={(v) => fmt(v, quote.currency)} />}
            {quote.low52 != null && quote.high52 != null && <RangeBar label="52W" low={quote.low52} high={quote.high52} value={quote.price} fmt={(v) => fmt(v, quote.currency)} />}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-4">
              <Stat label="Open" value={fmt(quote.open, quote.currency)} />
              <Stat label="Prev. close" value={fmt(quote.prevClose, quote.currency)} />
              <Stat label="Volume" value={compactNum(quote.volume, quote.currency)} />
              <Stat label="Exchange" value={quote.exchange} />
            </dl>
          </motion.section>
        )}
      </div>

      <motion.aside variants={rise} className="space-y-4 lg:sticky lg:top-[7.125rem] lg:self-start">
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Paper trade</h2>
          {tradable ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <motion.button whileTap={{ scale: 0.97 }} onClick={() => setPad('BUY')} className="rounded-md main-action py-3 text-sm font-bold">Paper buy</motion.button>
                <motion.button whileTap={{ scale: 0.97 }} onClick={() => setPad('SELL')} disabled={!holding}
                  className="rounded-md border border-line py-3 text-sm font-bold text-ink hover:bg-sunk disabled:cursor-not-allowed disabled:opacity-40">Paper sell</motion.button>
              </div>
              <p className="mt-3 text-xs text-muted">Available: <b className="num text-ink">{fmt(cash, quote!.currency)}</b> demo cash</p>
            </>
          ) : (
            <p className="text-sm text-muted">{!quote ? 'A market quote is required to place a paper order.' : quote.type === 'INDEX' ? 'This index tracks a group of stocks. Choose a stock to place an order.' : 'Paper orders support Indian and US stocks and ETFs.'}</p>
          )}
        </section>

        {holding && (
          <section className="card p-4">
            <h2 className="text-sm font-semibold">Your position</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <Stat label="Shares" value={String(holding.qty)} />
              <Stat label="Avg. price" value={fmt(holding.avg_price, holding.currency)} />
              <Stat label="Invested" value={fmt(holding.invested, holding.currency)} />
              <div><dt className="text-xs text-muted">Returns</dt><dd className={`num mt-0.5 font-semibold ${tone(holding.pnl)}`}>{fmtSigned(holding.pnl, holding.currency)} ({pct(holding.pnlPct)})</dd></div>
            </dl>
          </section>
        )}

        {openOrders.length > 0 && (
          <section className="card p-4">
            <h2 className="text-sm font-semibold">Open orders</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {openOrders.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2">
                  <span><b className={o.side === 'BUY' ? 'text-accent' : 'text-down'}>{o.side}</b> {o.qty} @ {o.limit_price ? fmt(o.limit_price, o.currency) : 'market'}</span>
                  <button onClick={async () => { await api.cancel(o.id); toast.ok('Order cancelled.'); od.reload() }} className="text-xs font-semibold text-muted hover:text-down">Cancel</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </motion.aside>

      {pad && quote && (
        <OrderPad quote={quote} side={pad} held={holding?.qty ?? 0} cash={cash} onClose={() => setPad(null)}
          onDone={() => { pf.reload(); od.reload() }} />
      )}
    </motion.div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="num mt-0.5 font-semibold">{value}</dd></div>
}

// ── "Show forecast" on the chart (USD/INR first) ──

interface FxForecast { series?: FxSeries; result?: ChartForecast; busy: boolean; fail?: { kind: ForecastFail['kind'] | 'source'; message: string }; stale: boolean; retry: () => void }

const daily = seriesLoader(() => api.fxUsdInr())
const RECHECK_MS = 5 * 60 * 1000

/** Loads the reference series and runs the model only after the user turns the forecast on. Late answers for an older horizon are dropped. */
function useFxForecast(on: boolean, horizon: Horizon): FxForecast {
  const [series, setSeries] = useState<FxSeries>()
  const [state, setState] = useState<{ horizon: Horizon; result?: ChartForecast; fail?: FxForecast['fail'] } | null>(null)
  const [attempt, setAttempt] = useState(0)
  // While the forecast is shown, check for newer rates when the tab comes back into view and every few minutes.
  const [tick, setTick] = useState(0)
  const held = useRef<FxSeries | null>(null)
  useEffect(() => {
    if (!on) return
    const check = () => { if (document.visibilityState === 'visible') setTick((n) => n + 1) }
    const timer = window.setInterval(check, RECHECK_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
  }, [on])
  useEffect(() => {
    if (!on) return
    let alive = true
    // A recheck keeps the current forecast on screen; only a new horizon starts from "loading".
    setState((prev) => (prev?.horizon === horizon && prev.result ? prev : { horizon }))
    void (async () => {
      let data: FxSeries
      try { data = await daily.load() } catch {
        if (alive) setState({ horizon, fail: { kind: 'source', message: 'The USD/INR reference rates could not be loaded. The source may be down or your connection dropped.' } })
        return
      }
      if (!alive) return
      if (!held.current || !sameSeries(held.current, data)) {
        // A newer observation: show it, and recompute from it instead of keeping the old projection.
        if (held.current) setState({ horizon })
        held.current = data
        setSeries(data)
      }
      try {
        const result = await chartForecast(data, horizon, browserPredict)
        if (alive) setState({ horizon, result })
      } catch (e) {
        const fail = e instanceof ForecastFail ? { kind: e.kind, message: e.message } : { kind: 'model' as const, message: 'The forecast could not be made.' }
        if (alive) setState({ horizon, fail })
      }
    })()
    return () => { alive = false }
  }, [on, horizon, attempt, tick])
  const current = state?.horizon === horizon ? state : null
  const behind = series ? (Date.now() - Date.parse(`${series.asOf}T00:00:00Z`)) / 864e5 > 5 : false
  return {
    series, result: current?.result, fail: current?.fail, busy: on && !!current && !current.result && !current.fail,
    stale: !!series && (series.stale || behind), retry: () => setAttempt((n) => n + 1),
  }
}

const FAIL_TITLE: Record<NonNullable<FxForecast['fail']>['kind'], string> = {
  history: 'Not enough history', model: 'Model error', connection: 'Connection problem', source: 'Source unavailable',
}

function ForecastSummary({ fc, horizon }: { fc: FxForecast; horizon: Horizon }) {
  const r = fc.result
  const end = r ? r.steps - 1 : 0
  return (
    <section aria-label="Forecast summary" aria-live="polite" className="forecast-summary border-t border-line px-4 py-3 text-sm">
      {fc.stale && fc.series && <p className="mb-2 text-xs text-warn">The latest reference rate is from {dayLabel(fc.series.asOf)}. The source has not updated since, so the forecast starts from that day.</p>}
      {fc.fail ? (
        <div className="flex flex-wrap items-center gap-3">
          <p><b>{FAIL_TITLE[fc.fail.kind]}.</b> <span className="text-muted">{fc.fail.message}</span></p>
          {fc.fail.kind !== 'history' && <button onClick={fc.retry} className="min-h-11 rounded-md border border-line px-3 text-xs font-semibold hover:bg-sunk">Try again</button>}
        </div>
      ) : !fc.series ? null : !r ? (
        <p className="text-muted" role="status">Running the forecast model in your browser for {horizon === '1w' ? '1 week (5 rates)' : '1 month (21 rates)'}…</p>
      ) : (
        <>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <div><dt className="text-xs text-muted">Projected median · {dayLabel(r.days[end])} (approx.)</dt><dd className="num font-semibold">{perUsd(r.middle[end])} per USD</dd></div>
            <div><dt className="text-xs text-muted">Simulated range · 10th–90th percentile of the model's past misses</dt>
              <dd className="num font-semibold">{r.low && r.high ? <>{perUsd(r.low[end])}–{perUsd(r.high[end])} per USD</> : 'Range unavailable'}</dd></div>
            <div><dt className="text-xs text-muted">Starts from</dt><dd className="num">{perUsd(r.from.close)} on {dayLabel(r.from.day)} (last observation)</dd></div>
            <div><dt className="text-xs text-muted">Input</dt><dd>USD/INR daily reference rates · {fc.series?.source} · as of {fc.series && dayLabel(fc.series.asOf)}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-muted">Past model performance: {recordText(r.record, r.steps, 'USD/INR')}</p>
          <p className="mt-1 text-xs text-muted">Educational simulation with IBM Granite TinyTimeMixer, run in your browser. A reference rate, not the live quote above. Future dates skip weekends but not holidays. Not advice. A rise means one US dollar costs more rupees.</p>
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer font-semibold text-muted hover:text-ink">Each day</summary>
            <table className="mt-2 w-full max-w-md text-left">
              <thead><tr className="text-muted"><th className="py-1 font-medium">Date (approx.)</th><th className="font-medium">Median</th><th className="font-medium">Range</th></tr></thead>
              <tbody className="num">{r.days.map((day, i) => (
                <tr key={day}><td className="py-0.5">{dayLabel(day)}</td><td>{perUsd(r.middle[i])}</td><td>{r.low && r.high ? `${perUsd(r.low[i])}–${perUsd(r.high[i])}` : '—'}</td></tr>
              ))}</tbody>
            </table>
          </details>
        </>
      )}
    </section>
  )
}
