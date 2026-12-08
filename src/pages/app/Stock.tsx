import { motion } from 'motion/react'
import { ArrowLeft, Bookmark, BookmarkCheck, CandlestickChart, LineChart, MessagesSquare } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type MarketSource } from '../../lib/api'
import { ForecastFail, chartForecast, dayLabel, hostedChartForecast, priceFormat, sameSeries, seriesLoader, type ChartForecast, type DailySeries, type Depth, type HostedFetch, type Horizon } from '../../lib/chartForecast'
import { browserPredict, recordText } from '../../lib/forecast'
import { loadHistories } from '../../lib/terminalData'
import { ForecastChart } from '../../components/app/ForecastChart'
import { ForecastDock, useForecastPrefs } from '../../components/app/ForecastDock'
import { compactNum, exch, fmt, fmtSigned, pct, ticker, tone } from '../../lib/money'
import { DUR, EASE, rise, stagger } from '../../lib/motion'
import { usePoll } from '../../lib/usePoll'
import { LiveChart, type PriceLine } from '../../components/app/LiveChart'
import { OrderPad } from '../../components/app/OrderPad'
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
  const [prefs, setPrefs] = useForecastPrefs(symbol)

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
  // The forecast waits for the quote, so a mistyped symbol never starts a model.
  const showForecast = prefs.on && !!quote
  const fc = useChartForecast(symbol, showForecast, prefs.depth, prefs.horizon)
  const dailyChart = showForecast && !!fc.series
  const isFx = symbol === 'INR=X'
  const subject = isFx ? 'USD/INR' : ticker(symbol)
  const money = priceFormat(symbol, quote?.currency)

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
                <Link to={`/app/feed?c=${encodeURIComponent(`stock:${symbol}`)}`} className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-accent hover:bg-sunk">
                  <MessagesSquare size={13} aria-hidden /> Discuss
                </Link>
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
            {dailyChart ? <ForecastChart series={fc.series!} result={fc.result ?? null} format={money} pastLabel={isFx ? 'Reference' : 'Close'} />
              : bars.length ? <LiveChart bars={bars} mode={mode} intraday={range === '1D' || range === '1W'} lines={lines} />
              : <div className="grid h-[340px] place-items-center text-sm text-muted">{ch.error || ch.data ? 'No chart data.' : 'Loading chart...'}</div>}
          </div>
          {!dailyChart && bars.length > 0 && ch.data?.source && (
            <p className="px-4 pb-2 text-xs text-muted">Chart data · {SOURCE_NAMES[ch.data.source]}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2">
            {dailyChart ? (
              <p className="flex min-h-11 items-center px-2 text-xs font-semibold text-muted">
                Forecast · {prefs.horizon === '1w' ? '1 week' : '1 month'} · {fc.fellBack ? 'Quick (Detailed unavailable)' : prefs.depth === 'quick' ? 'Quick' : 'Detailed'}
              </p>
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
            {showForecast && !fc.series && !fc.fail && <span role="status" className="text-xs text-muted">Loading daily {isFx ? 'USD/INR rates' : 'prices'} for the forecast…</span>}
            </>}
            <div className="ml-auto flex flex-wrap items-center gap-2">
            {!dailyChart && <div className="flex rounded-md border border-line p-0.5">
              {([['line', LineChart], ['candle', CandlestickChart]] as const).map(([m, Icon]) => (
                <button key={m} onClick={() => setMode(m)} aria-label={`${m} chart`} aria-pressed={mode === m}
                  className={`grid size-10 place-items-center rounded ${mode === m ? 'bg-sunk text-ink' : 'text-muted hover:text-ink'}`}><Icon size={15} /></button>
              ))}
            </div>}
            </div>
          </div>
          {showForecast && <ForecastSummary fc={fc} horizon={prefs.horizon} depth={prefs.depth} subject={subject} isFx={isFx} money={money} />}
        </motion.section>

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

      {quote && <ForecastDock prefs={prefs} onChange={setPrefs} busy={fc.busy || (showForecast && !fc.series && !fc.fail)} label={subject} />}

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

// ── The forecast on the chart, set from the floating Forecast button ──

type Fail = { kind: ForecastFail['kind'] | 'source'; message: string }
interface StockForecast { series?: DailySeries; result?: ChartForecast; busy: boolean; fail?: Fail; fellBack: boolean; stale: boolean; retry: () => void }

const fx = seriesLoader(() => api.fxUsdInr())
const loaders = new Map<string, ReturnType<typeof seriesLoader>>()
/** USD/INR uses the ECB reference rates. Every other symbol uses its completed daily closes over 5 years, as the Desk does. */
function loaderFor(symbol: string) {
  if (symbol === 'INR=X') return fx
  let loader = loaders.get(symbol)
  if (!loader) {
    loader = seriesLoader(async () => {
      const { histories } = await loadHistories([symbol], '5YD')
      const history = histories[0]
      const last = history?.bars[history.bars.length - 1]
      if (!history || !last) throw new Error(`No daily history for ${symbol}.`)
      return {
        symbol, unit: 'price', source: history.source ? SOURCE_NAMES[history.source] : 'Yahoo Finance',
        provider: history.source ?? 'yahoo', asOf: last.day, fetchedAt: Date.now(), stale: false,
        points: history.bars.map((bar) => ({ day: bar.day, close: bar.close })),
      }
    })
    loaders.set(symbol, loader)
  }
  return loader
}

const askServer: HostedFetch = async (symbol, horizon) => {
  const res = await fetch('/api/forecast', {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ symbol, horizon }),
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

const RECHECK_MS = 5 * 60 * 1000

/**
 * Loads the daily series and runs the chosen model only while the forecast is on. Late answers for an older
 * symbol, depth or horizon are dropped. Detailed falls back to Quick, and says so, when the site has no forecast server.
 */
function useChartForecast(symbol: string, on: boolean, depth: Depth, horizon: Horizon): StockForecast {
  const want = `${symbol}|${depth}|${horizon}`
  const [series, setSeries] = useState<DailySeries>()
  const [state, setState] = useState<{ want: string; result?: ChartForecast; fail?: Fail; fellBack?: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  // While the forecast is shown, check for newer prices when the tab comes back into view and every few minutes.
  const [tick, setTick] = useState(0)
  const held = useRef<DailySeries | null>(null)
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
    // A recheck keeps the current forecast on screen; a new symbol, depth or horizon starts from "loading".
    setState((prev) => (prev?.want === want && prev.result ? prev : { want }))
    if (held.current && held.current.symbol !== symbol) { held.current = null; setSeries(undefined) }
    void (async () => {
      let data: DailySeries
      try { data = await loaderFor(symbol).load() } catch {
        if (alive) setState({ want, fail: { kind: 'source', message: symbol === 'INR=X' ? 'The USD/INR reference rates could not be loaded. The source may be down or your connection dropped.' : 'The daily prices could not be loaded. The source may be down or your connection dropped.' } })
        return
      }
      if (!alive) return
      if (!held.current || !sameSeries(held.current, data)) {
        // A newer observation: show it, and recompute from it instead of keeping the old projection.
        if (held.current) setState({ want })
        held.current = data
        setSeries(data)
      }
      const quick = () => chartForecast(data, horizon, browserPredict)
      try {
        if (depth === 'quick') {
          const result = await quick()
          if (alive) setState({ want, result })
          return
        }
        try {
          const result = await hostedChartForecast(data, horizon, askServer)
          if (alive) setState({ want, result })
        } catch (e) {
          if (!(e instanceof ForecastFail && e.kind === 'setup')) throw e
          const result = await quick()
          if (alive) setState({ want, result, fellBack: true })
        }
      } catch (e) {
        const fail = e instanceof ForecastFail ? { kind: e.kind, message: e.message } : { kind: 'model' as const, message: 'The forecast could not be made.' }
        if (alive) setState({ want, fail })
      }
    })()
    return () => { alive = false }
  }, [on, symbol, depth, horizon, want, attempt, tick])
  const current = state?.want === want ? state : null
  const shown = series?.symbol === symbol ? series : undefined
  const behind = shown ? (Date.now() - Date.parse(`${shown.asOf}T00:00:00Z`)) / 864e5 > 5 : false
  return {
    series: shown, result: current?.result, fail: current?.fail, fellBack: !!current?.fellBack,
    busy: on && !!current && !current.result && !current.fail,
    stale: !!shown && (shown.stale || behind), retry: () => setAttempt((n) => n + 1),
  }
}

const FAIL_TITLE: Record<Fail['kind'], string> = {
  history: 'Not enough history', model: 'Model error', connection: 'Connection problem', source: 'Source unavailable', setup: 'No forecast server',
}

function ForecastSummary({ fc, horizon, depth, subject, isFx, money }: {
  fc: StockForecast; horizon: Horizon; depth: Depth; subject: string; isFx: boolean; money: (value: number) => string
}) {
  const r = fc.result
  const end = r ? r.steps - 1 : 0
  const per = isFx ? ' per USD' : ''
  const detailed = r?.depth === 'detailed'
  return (
    <section aria-label="Forecast summary" aria-live="polite" className="forecast-summary border-t border-line px-4 py-3 text-sm">
      {fc.stale && fc.series && <p className="mb-2 text-xs text-warn">The latest {isFx ? 'reference rate' : 'daily close'} is from {dayLabel(fc.series.asOf)}. The source has not updated since, so the forecast starts from that day.</p>}
      {fc.fellBack && <p className="mb-2 text-xs text-muted">Detailed needs a forecast server, and this site has none connected yet. Showing Quick instead.</p>}
      {fc.fail ? (
        <div className="flex flex-wrap items-center gap-3">
          <p><b>{FAIL_TITLE[fc.fail.kind]}.</b> <span className="text-muted">{fc.fail.message}</span></p>
          {fc.fail.kind !== 'history' && <button onClick={fc.retry} className="min-h-11 rounded-md border border-line px-3 text-xs font-semibold hover:bg-sunk">Try again</button>}
        </div>
      ) : !fc.series ? null : !r ? (
        <p className="text-muted" role="status">{depth === 'quick' ? 'Running the forecast model in your browser' : 'Asking the server’s forecast model'} for {horizon === '1w' ? '1 week (5 trading days)' : '1 month (21 trading days)'}…</p>
      ) : (
        <>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <div><dt className="text-xs text-muted">Projected median · {dayLabel(r.days[end])} (approx.)</dt><dd className="num font-semibold">{money(r.middle[end])}{per}</dd></div>
            <div><dt className="text-xs text-muted">Range · 10th–90th percentile {detailed ? 'from the model' : 'of the model’s past misses'}</dt>
              <dd className="num font-semibold">{r.low && r.high ? <>{money(r.low[end])}–{money(r.high[end])}{per}</> : 'Range unavailable'}</dd></div>
            <div><dt className="text-xs text-muted">Starts from</dt><dd className="num">{money(r.from.close)} on {dayLabel(r.from.day)} (last {isFx ? 'observation' : 'daily close'})</dd></div>
            <div><dt className="text-xs text-muted">Input</dt><dd>{isFx ? 'USD/INR daily reference rates' : `${subject} daily closes`} · {fc.series.source} · as of {dayLabel(fc.series.asOf)}</dd></div>
          </dl>
          {r.record && <p className="mt-2 text-xs text-muted">Past model performance: {recordText(r.record, r.steps, subject)}</p>}
          <p className="mt-1 text-xs text-muted">
            Model: {r.model}. {isFx ? 'A reference rate, not the live quote above.' : 'Made from completed daily closes, not today’s live price.'} Future dates skip weekends but not holidays. Not advice.{isFx ? ' A rise means one US dollar costs more rupees.' : ''}
          </p>
          <details className="mt-2 text-xs" open={detailed}>
            <summary className="cursor-pointer font-semibold text-muted hover:text-ink">Each day</summary>
            <table className="mt-2 w-full max-w-md text-left">
              <thead><tr className="text-muted"><th className="py-1 font-medium">Date (approx.)</th><th className="font-medium">Median</th><th className="font-medium">Range</th></tr></thead>
              <tbody className="num">{r.days.map((day, i) => (
                <tr key={day}><td className="py-0.5">{dayLabel(day)}</td><td>{money(r.middle[i])}</td><td>{r.low && r.high ? `${money(r.low[i])}–${money(r.high[i])}` : '—'}</td></tr>
              ))}</tbody>
            </table>
          </details>
        </>
      )}
    </section>
  )
}
