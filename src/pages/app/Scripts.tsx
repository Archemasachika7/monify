import { motion } from 'motion/react'
import { FlaskConical, Play, Plus, Save, Share2, Square, Trash2 } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, ApiError, type Script } from '../../lib/api'
import { fmt, fmtSigned, pct, ticker, tone } from '../../lib/money'
import { rise, stagger } from '../../lib/motion'
import { BAR_SIZES, finishedBars, flipBars, IN_SAMPLE, runInTurn, sendOnce, type backtestStrategy, type BarSize, type decide } from '../../lib/strategy'
import { marketOf } from '../../lib/terminalMath'
import { SymbolSearch } from '../../components/app/SymbolSearch'
import { toast } from '../../components/app/Toast'
import { KeepCard } from '../../components/app/KeepCard'
import { ForecastButton } from '../../components/app/ForecastButton'

const Editor = lazy(() => import('../../components/app/CodeEditor'))

const TEMPLATES: Record<string, string> = {
  'SMA crossover': `// Buy when the fast average crosses above the slow one, sell when it crosses below.
// Runs once per finished bar. Orders trade at the next price, not at ctx.price.
// ctx: price, closes[], position {qty, avg}, waiting {buy, sell}, cash, state{}, buy(qty, {stop, target}), sell(qty), log(...)
// A stop and target are optional. Backtests use them (stop checked first); live runs do not place them yet.
// helpers: sma(arr,n), ema(arr,n), rsi(arr,n), highest(arr,n), lowest(arr,n)
function onTick(ctx) {
  const fast = sma(ctx.closes, 5)
  const slow = sma(ctx.closes, 20)
  if (isNaN(slow)) return
  const wasAbove = ctx.state.above
  ctx.state.above = fast > slow
  if (fast > slow && wasAbove === false && ctx.position.qty === 0) {
    const qty = Math.floor((ctx.cash * 0.2) / ctx.price)   // use 20% of cash
    ctx.buy(qty); ctx.log('Golden cross, buying', qty)
  }
  if (fast < slow && wasAbove === true && ctx.position.qty > 0) {
    ctx.sell(ctx.position.qty); ctx.log('Death cross, selling all')
  }
}`,
  'RSI dip buyer': `// Buy oversold dips (RSI < 30), take profit when RSI > 65 or price is 8% below cost.
function onTick(ctx) {
  const r = rsi(ctx.closes, 14)
  if (isNaN(r)) return
  const pos = ctx.position
  if (pos.qty === 0 && r < 30) {
    ctx.buy(Math.floor((ctx.cash * 0.25) / ctx.price))
    ctx.log('RSI', r.toFixed(1), 'oversold: buy')
  } else if (pos.qty > 0 && (r > 65 || ctx.price < pos.avg * 0.92)) {
    ctx.sell(pos.qty)
    ctx.log('RSI', r.toFixed(1), ctx.price < pos.avg * 0.92 ? 'stop-loss hit' : 'target hit', ': sell')
  }
}`,
  'Breakout, stop and 2R target': `// Buy a 20-bar breakout with a stop under the 10-bar low and a target two times the risk (2R).
// The backtest checks the stop before the target inside each bar, and fills a gap through the stop at the open.
// Results are shown in R: +2R is a full target, -1R a full stop.
function onTick(ctx) {
  const c = ctx.closes
  if (c.length < 21 || ctx.position.qty > 0) return
  const prior = c.slice(0, -1)
  if (ctx.price > highest(prior, 20)) {
    const stop = lowest(prior, 10)
    const risk = ctx.price - stop
    if (risk <= 0) return
    const qty = Math.floor((ctx.cash * 0.3) / ctx.price)
    ctx.buy(qty, { stop, target: ctx.price + 2 * risk })
    ctx.log('Breakout, stop', stop.toFixed(2), 'target', (ctx.price + 2 * risk).toFixed(2))
  }
}`,
  '20-bar breakout': `// Buy a breakout above the 20-bar high; exit below the 10-bar low (a classic Turtle-style rule).
function onTick(ctx) {
  const c = ctx.closes
  if (c.length < 21) return
  const prior = c.slice(0, -1)
  if (ctx.position.qty === 0 && ctx.price > highest(prior, 20)) {
    ctx.buy(Math.floor((ctx.cash * 0.3) / ctx.price)); ctx.log('Breakout above', highest(prior, 20).toFixed(2))
  } else if (ctx.position.qty > 0 && ctx.price < lowest(prior, 10)) {
    ctx.sell(ctx.position.qty); ctx.log('Broke 10-bar low, exit')
  }
}`,
}

interface Log { t: string; text: string; kind: 'info' | 'trade' | 'err' }
type BT = ReturnType<typeof backtestStrategy> & { start: number; currency: string; symbol: string; bars: BarSize; flipped: boolean; from: number; name: string; code: string }
type Reply = { type: 'ready' } | ({ type: 'tick' } & ReturnType<typeof decide>) | ({ type: 'backtest' } & ReturnType<typeof backtestStrategy>) | { type: 'error'; message: string }
/** True if an order may have reached the server, but no clear answer came back. */
const unsure = (e: unknown) => !(e instanceof ApiError) || e.status >= 500

const INTERVALS = [15, 30, 60] as const
const MAX_ORDERS = 25
/** The script failed or ran for too long. Connection problems do not stop a run, but this does. */
class ScriptError extends Error {}

export function Scripts() {
  const [list, setList] = useState<Script[]>([])
  // A script opened from a feed post arrives in the page's state.
  const shared = (useLocation().state as { shared?: { name: string; symbol: string | null; code: string } } | null)?.shared
  const [cur, setCur] = useState<Partial<Script>>(() => shared
    ? { name: `Copy of ${shared.name}`.slice(0, 80), symbol: shared.symbol ?? 'RELIANCE.NS', code: shared.code }
    : { name: 'SMA crossover', symbol: 'RELIANCE.NS', code: TEMPLATES['SMA crossover'] })
  const [running, setRunning] = useState(false)
  const [every, setEvery] = useState<(typeof INTERVALS)[number]>(30)
  const [size, setSize] = useState<BarSize>('day')
  const [logs, setLogs] = useState<Log[]>([])
  const [bt, setBt] = useState<BT | null>(null)
  // Runs the same long-only rules on the chart turned upside down, to see how they would do as shorts.
  const [flip, setFlip] = useState(false)
  const [testing, setTesting] = useState(false)
  const worker = useRef<Worker | null>(null)
  const halt = useRef<(() => void) | null>(null)
  const nextId = useRef(0)

  const log = useCallback((text: string, kind: Log['kind'] = 'info') =>
    setLogs((l) => [{ t: new Date().toLocaleTimeString('en-IN'), text, kind }, ...l].slice(0, 300)), [])

  useEffect(() => { api.scripts().then((r) => setList(r.scripts)).catch(() => {}) }, [])
  useEffect(() => () => stop(), [])

  const newWorker = () => new Worker(new URL('../../lib/strategyWorker.ts', import.meta.url), { type: 'module' })

  const save = async () => {
    try {
      const { script } = await api.saveScript(cur)
      setCur(script)
      setList((l) => [script, ...l.filter((s) => s.id !== script.id)])
      toast.ok('Script saved.')
    } catch (e) { toast.err((e as Error).message) }
  }

  const remove = async (id: number) => {
    if (!window.confirm('Delete this script?')) return
    await api.deleteScript(id)
    setList((l) => l.filter((s) => s.id !== id))
    if (cur.id === id) setCur({ name: 'SMA crossover', symbol: 'RELIANCE.NS', code: TEMPLATES['SMA crossover'] })
  }

  function stop() {
    halt.current?.()
    halt.current = null
    worker.current?.terminate()
    worker.current = null
    setRunning(false)
  }

  // Ask the worker and wait for the reply with the same ID. The time limit stops a script that never finishes.
  const ask = (w: Worker, msg: object, seconds = 1.5) => new Promise<Reply>((resolve, reject) => {
    const id = ++nextId.current
    const done = () => { clearTimeout(t); w.removeEventListener('message', hear) }
    const hear = (e: MessageEvent) => { if (e.data.id === id) { done(); resolve(e.data) } }
    const t = setTimeout(() => { done(); reject(new ScriptError(`Script took longer than ${seconds}s and was stopped.`)) }, seconds * 1000)
    w.addEventListener('message', hear)
    w.postMessage({ ...msg, id })
  }).then((reply) => {
    if (reply.type === 'error') throw new ScriptError(reply.message)
    return reply
  })

  const loadBars = async (symbol: string, bars: BarSize) =>
    finishedBars((await api.chart(symbol, BAR_SIZES[bars].range)).bars, bars, marketOf(symbol))

  const account = async (symbol: string) => {
    const [{ quotes }, pf, { orders }] = await Promise.all([api.quotes([symbol]), api.portfolio(), api.orders()])
    const q = quotes[0]
    if (!q) throw new Error('No live price right now. Trying again at the next check.')
    const h = pf.holdings.find((x) => x.symbol === q.symbol)
    const open = orders.filter((o) => o.status === 'OPEN' && o.symbol === q.symbol)
    const total = (side: 'BUY' | 'SELL') => open.filter((o) => o.side === side).reduce((sum, o) => sum + o.qty, 0)
    return { q, tick: {
      position: { qty: h?.qty ?? 0, avg: h?.avg_price ?? 0 }, cash: pf.funds.find((f) => f.currency === q.currency)?.cash ?? 0,
      marketOpen: q.marketOpen, waiting: { buy: total('BUY'), sell: total('SELL') },
    } }
  }

  const start = async () => {
    const symbol = cur.symbol ?? 'RELIANCE.NS'
    const bars = size
    setLogs([])
    const w = newWorker()
    worker.current = w
    setRunning(true)
    // False once the run has stopped, even if another run has started.
    const live = () => worker.current === w
    let sent = 0
    try {
      if ((await api.health()).orderRequestIds !== true) throw new Error('Update the KellyOS server before running scripts from this version.')
      await ask(w, { type: 'init', code: cur.code })
      const [past, now] = await Promise.all([loadBars(symbol, bars), account(symbol)])
      if (!past.length) throw new Error('No finished price bars are available for this stock.')
      await ask(w, { type: 'warm', bars: past, tick: now.tick }, 10)
      if (!live()) return
      let latest = past[past.length - 1].time
      log(`Started on ${ticker(symbol)} with ${BAR_SIZES[bars].label.toLowerCase()} and demo money. Checking for a new finished bar every ${every}s. Max ${MAX_ORDERS} orders this run.`)

      const check = async () => {
        if (!live()) return
        try {
          const all = await loadBars(symbol, bars)
          const fresh = all.filter((b) => b.time > latest)
          if (!fresh.length || !live()) return
          const { q, tick } = await account(symbol)
          // After a break, such as the computer sleeping, catch up on missed bars. Only the newest bar can place an order.
          if (fresh.length > 1) {
            const missed = fresh.slice(0, -1)
            for (const bar of missed) {
              const closes = all.filter((b) => b.time <= bar.time).map((b) => b.close)
              await ask(w, { type: 'tick', tick: { ...tick, price: bar.close, time: bar.time, closes } })
            }
            log(`Caught up on ${missed.length} missed ${missed.length === 1 ? 'bar' : 'bars'} without placing orders.`)
          }
          const bar = fresh[fresh.length - 1]
          latest = bar.time
          const res = await ask(w, { type: 'tick', tick: { ...tick, price: bar.close, time: bar.time, closes: all.map((b) => b.close) } })
          if (res.type !== 'tick' || !live()) return
          res.logs.forEach((l) => log(l))
          if (res.blocked) log(`Did not place ${res.blocked === 1 ? 'a new order' : `${res.blocked} new orders`}, because another order for ${ticker(symbol)} is still waiting.`)
          for (const o of res.orders) {
            if (!live()) return
            if (sent >= MAX_ORDERS) { log(`Order limit (${MAX_ORDERS}) reached. Stopping.`, 'err'); stop(); return }
            sent++
            try {
              const { order } = await sendOnce((clientId) => api.place({ symbol: q.symbol, side: o.side, type: 'MARKET', qty: o.qty, source: 'script', clientId }), unsure)
              log(`${o.side} ${order.qty} ${ticker(q.symbol)} → ${order.status}${order.fill_price ? ` at ${fmt(order.fill_price, q.currency)}` : order.note ? ` (${order.note})` : ''}`, 'trade')
              window.dispatchEvent(new Event('portfolio-changed'))
            } catch (e) {
              if (unsure(e)) {
                log(`Could not confirm the ${o.side} order. Stopping. Check Orders before you start again.`, 'err')
                if (live()) stop()
                return
              }
              log(`${o.side} rejected: ${(e as Error).message}`, 'err')
            }
          }
        } catch (e) {
          if (!live()) return
          log((e as Error).message, 'err')
          if (e instanceof ScriptError) stop()
        }
      }
      halt.current = runInTurn(check, every * 1000)
    } catch (e) {
      if (!live()) return
      log((e as Error).message, 'err')
      stop()
    }
  }

  const backtest = async () => {
    const symbol = cur.symbol ?? 'RELIANCE.NS'
    const bars = size
    setTesting(true); setBt(null)
    const w = newWorker()
    try {
      const [past, { quotes }] = await Promise.all([loadBars(symbol, bars), api.quotes([symbol])])
      if (past.length < 2) throw new Error('There are not enough finished price bars to test this stock.')
      const currency = quotes[0]?.currency ?? (marketOf(symbol) === 'IN' ? 'INR' : 'USD')
      const cash = currency === 'INR' ? 1_000_000 : 10_000
      const res = await ask(w, { type: 'backtest', code: cur.code, bars: flip ? flipBars(past) : past, cash, currency }, 10)
      if (res.type !== 'backtest') return
      setBt({ ...res, start: cash, currency, symbol, bars, flipped: flip, from: past[0].time, name: cur.name ?? 'Untitled strategy', code: cur.code ?? '' })
      res.logs.slice(0, 40).forEach((l) => log(l))
    } catch (e) { toast.err((e as Error).message) } finally { w.terminate(); setTesting(false) }
  }

  const ret = bt ? ((bt.final.value - bt.start) / bt.start) * 100 : 0
  const closed = bt?.trades.filter((t) => t.pnl != null) ?? []
  const wins = closed.filter((t) => (t.pnl ?? 0) > 0).length

  return (
    <motion.div variants={stagger(3, 0.06)} initial="hidden" animate="show" className="space-y-4">
      <motion.div variants={rise} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Strategy scripts</h1>
          <p className="text-sm text-muted">Backtest JavaScript strategies, then run them with virtual money while this tab is open. Both use the same finished price bars.</p>
        </div>
        <Link to="/app/scripts/python" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-panel px-3 text-sm font-semibold text-accent"><FlaskConical size={16} /> Python backtest</Link>
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <motion.aside variants={rise} className="space-y-4">
          <section className="card p-2">
            <p className="px-2 py-1 text-xs font-semibold text-muted">Templates</p>
            {Object.keys(TEMPLATES).map((k) => (
              <button key={k} disabled={running} onClick={() => setCur({ name: k, symbol: cur.symbol, code: TEMPLATES[k] })}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-sunk disabled:opacity-50"><Plus size={13} className="text-muted" />{k}</button>
            ))}
          </section>
          <section className="card p-2">
            <p className="px-2 py-1 text-xs font-semibold text-muted">Saved</p>
            {list.map((s) => (
              <div key={s.id} className={`group flex items-center rounded ${cur.id === s.id ? 'bg-accent-soft' : 'hover:bg-sunk'}`}>
                <button disabled={running} onClick={() => setCur(s)} className="min-w-0 flex-1 px-2 py-1.5 text-left text-sm">
                  <span className="block truncate font-medium">{s.name}</span><span className="text-xs text-muted">{ticker(s.symbol)}</span>
                </button>
                <button onClick={() => remove(s.id)} aria-label={`Delete ${s.name}`} className="px-2 text-muted opacity-0 hover:text-down group-hover:opacity-100"><Trash2 size={13} /></button>
              </div>
            ))}
            {!list.length && <p className="px-2 py-2 text-xs text-muted">Nothing saved yet.</p>}
          </section>
        </motion.aside>

        <motion.div variants={rise} className="min-w-0 space-y-4">
          <section className="card">
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <input value={cur.name ?? ''} onChange={(e) => setCur({ ...cur, name: e.target.value })} aria-label="Script name"
                className="w-full rounded-md border border-transparent px-2 py-1.5 text-sm font-semibold outline-none hover:border-line focus:border-accent" />
              <div className="w-56"><SymbolSearch placeholder={`Symbol: ${ticker(cur.symbol ?? '')}`} onPick={(r) => setCur({ ...cur, symbol: r.symbol })} /></div>
              <select value={size} onChange={(e) => { setSize(e.target.value as BarSize); setBt(null) }} disabled={running || testing} aria-label="Price bars"
                className="min-h-10 rounded-md border border-line bg-panel px-2 py-2 text-sm">
                {(Object.keys(BAR_SIZES) as BarSize[]).map((key) => <option key={key} value={key}>{BAR_SIZES[key].label}</option>)}
              </select>
              <label className="flex min-h-10 items-center gap-2 rounded-md border border-line bg-panel px-2 text-sm" title="Runs your rules on the chart turned upside down, which tests them as shorts">
                <input type="checkbox" checked={flip} onChange={(e) => { setFlip(e.target.checked); setBt(null) }} disabled={testing} /> Flipped chart
              </label>
              <select value={every} onChange={(e) => setEvery(Number(e.target.value) as 15)} disabled={running} aria-label="Check interval"
                className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
                {INTERVALS.map((s) => <option key={s} value={s}>check every {s}s</option>)}
              </select>
              <button onClick={save} className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-semibold hover:bg-sunk"><Save size={14} />Save</button>
              <button onClick={backtest} disabled={testing || running} className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-semibold hover:bg-sunk disabled:opacity-50">
                <FlaskConical size={14} />{testing ? 'Testing...' : 'Backtest'}</button>
              {running
                ? <button onClick={() => { stop(); log('Stopped by you.') }} className="flex items-center gap-1.5 rounded-md bg-down px-3 py-2 text-sm font-bold text-panel"><Square size={13} />Stop</button>
                : <button onClick={start} className="flex items-center gap-1.5 rounded-md main-action px-3 py-2 text-sm font-bold"><Play size={13} />Run live</button>}
            </div>
            <p className="border-b border-line bg-sunk px-4 py-2 text-xs text-muted">
              {size === 'day'
                ? 'Live runs decide once after each trading day ends, so this tab must stay open until the next one. Nothing is traded when you press Run live.'
                : 'Live runs decide after each 15-minute bar ends. Prices can be late, so this can take up to 20 minutes more. Nothing is traded when you press Run live.'}
            </p>
            <Suspense fallback={<div className="h-[380px] animate-pulse bg-sunk" />}>
              <Editor value={cur.code ?? ''} onChange={(code) => setCur((c) => ({ ...c, code }))} readOnly={running} />
            </Suspense>
          </section>

          {bt && (
            <section className="card p-4">
              <h2 className="text-sm font-semibold">Backtest: {ticker(bt.symbol)}, {BAR_SIZES[bt.bars].period}{bt.flipped ? ', flipped chart (tests the rules as shorts)' : ''}</h2>
              <dl className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
                <div><dt className="text-xs text-muted">Strategy return</dt><dd className={`num text-lg font-bold ${tone(ret)}`}>{pct(ret)}</dd></div>
                <div><dt className="text-xs text-muted">Buy & hold</dt><dd className={`num text-lg font-bold ${tone(bt.buyHold)}`}>{pct(bt.buyHold)}</dd></div>
                <div><dt className="text-xs text-muted">Final value</dt><dd className="num text-lg font-bold">{fmt(bt.final.value, bt.currency, 0)}</dd></div>
                <div><dt className="text-xs text-muted">Trades</dt><dd className="num text-lg font-bold">{bt.trades.length}</dd></div>
                <div><dt className="text-xs text-muted">Win rate</dt><dd className="num text-lg font-bold">{closed.length ? `${Math.round((wins / closed.length) * 100)}%` : '—'}</dd></div>
              </dl>
              {(bt.split || bt.avgR != null) && (
                <dl className="mt-3 grid grid-cols-2 gap-4 border-t border-line pt-3 text-sm sm:grid-cols-4">
                  {bt.split && <div title="The first part of the period, where a script is usually written and tuned"><dt className="text-xs text-muted">First {Math.round(IN_SAMPLE * 100)}% (in-sample)</dt><dd className={`num font-bold ${tone(bt.split.inSample)}`}>{pct(bt.split.inSample)}</dd></div>}
                  {bt.split && <div title="The last part, which tuning did not see. If it is much worse, the rules were probably fitted to the past"><dt className="text-xs text-muted">Last {Math.round((1 - IN_SAMPLE) * 100)}% (unseen)</dt><dd className={`num font-bold ${tone(bt.split.outOfSample)}`}>{pct(bt.split.outOfSample)}</dd></div>}
                  {bt.avgR != null && <div title="Average result per trade, measured in units of the money risked between entry and stop"><dt className="text-xs text-muted">Average per trade</dt><dd className={`num font-bold ${tone(bt.avgR)}`}>{bt.avgR >= 0 ? '+' : ''}{bt.avgR.toFixed(2)}R</dd></div>}
                  {bt.avgR != null && <div><dt className="text-xs text-muted">Trades with a stop</dt><dd className="num font-bold">{bt.rTrades}</dd></div>}
                </dl>
              )}
              {bt.trades.length > 0 && (
                <ul className="mt-3 max-h-40 space-y-1 overflow-auto border-t border-line pt-3 text-xs">
                  {bt.trades.map((t, i) => (
                    <li key={i} className="num flex gap-3">
                      <span className="text-muted">{new Date(t.time * 1000).toLocaleString('en-IN', bt.bars === 'day' ? { dateStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' })}</span>
                      <b className={t.side === 'BUY' ? 'text-accent' : 'text-down'}>{t.side}</b>
                      <span>{t.qty} @ {fmt(t.price, bt.currency)}</span>
                      {t.pnl != null && <span className={tone(t.pnl)}>{fmtSigned(t.pnl, bt.currency)}</span>}
                      {t.r != null && <span className={tone(t.r)}>{t.r >= 0 ? '+' : ''}{t.r.toFixed(2)}R</span>}
                      {t.reason && <span className="text-muted">{t.reason === 'gap' ? 'gap through stop' : t.reason}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {bt.skipped > 0 && <p className="mt-3 text-xs text-muted">{bt.skipped} {bt.skipped === 1 ? 'order was' : 'orders were'} skipped because there was not enough cash or too few shares. A live run would refuse {bt.skipped === 1 ? 'it' : 'them'} too.</p>}
              {bt.unfilled > 0 && <p className="mt-3 text-xs text-muted">The last bar created {bt.unfilled} {bt.unfilled === 1 ? 'order' : 'orders'}, but there is no next price yet.</p>}
              <p className="mt-3 text-xs text-muted">Each order trades at the next bar's opening price and pays the same estimated charges as a demo order. Stops are checked before targets inside a bar, and a gap through a stop fills at the open. Live prices and costs will differ. Past results do not predict future returns.</p>
              {bt.currency === 'INR' && closed.length > 0 && (
                <div className="mt-4">
                  <KeepCard heading="What you’d actually keep from this test"
                    fills={bt.trades.map((t) => ({ symbol: bt.symbol, side: t.side, qty: t.qty, price: t.price, time: t.time * 1000 }))}
                    intro="The same trades with real Indian charges and tax, by how long each was held. Charges here may differ from the estimate above." empty="" />
                </div>
              )}
              <div className="mt-4"><ForecastButton symbol={bt.symbol} currency={bt.currency} /></div>
              <ShareRun bt={bt} />
            </section>
          )}

          <section className="card">
            <header className="flex items-center justify-between border-b border-line px-4 py-2">
              <h2 className="text-sm font-semibold">Console {running && <span className="ml-2 rounded bg-up-soft px-1.5 py-px text-[10px] font-semibold text-up">RUNNING</span>}</h2>
              <button onClick={() => setLogs([])} className="text-xs text-muted hover:text-ink">Clear</button>
            </header>
            <ol className="num max-h-64 overflow-auto px-4 py-2 font-mono text-xs">
              {logs.map((l, i) => (
                <li key={i} className={`py-0.5 ${l.kind === 'err' ? 'text-down' : l.kind === 'trade' ? 'font-semibold text-accent' : ''}`}><span className="text-muted">{l.t}</span> {l.text}</li>
              ))}
              {!logs.length && <li className="py-4 text-center text-muted">Run or backtest a script to see output here.</li>}
            </ol>
          </section>
        </motion.div>
      </div>
    </motion.div>
  )
}

/** Shares a finished backtest to the feed. Only the trades go to the server, which prices them again from the chart. */
function ShareRun({ bt }: { bt: BT }) {
  const [open, setOpen] = useState(false)
  const [caption, setCaption] = useState('')
  const [withCode, setWithCode] = useState(true)
  const [room, setRoom] = useState('strategies')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => { setDone(false); setOpen(false) }, [bt])
  if (bt.flipped) return <p className="mt-3 text-xs text-muted">Flipped-chart runs cannot be shared, because their prices are not the real chart.</p>
  if (!bt.trades.length) return null
  const share = async () => {
    setBusy(true)
    try {
      await api.social.shareBacktest({
        symbol: bt.symbol, barSize: bt.bars, from: bt.from, title: bt.name, caption, code: withCode ? bt.code : null, community: room,
        trades: bt.trades.map((t) => ({ time: t.time, side: t.side, qty: t.qty, price: t.price, ...(t.reason ? { reason: t.reason } : {}) })),
      })
      setDone(true); setOpen(false); toast.ok('Shared to the feed.')
    } catch (e) {
      toast.err((e as Error).message)
    } finally { setBusy(false) }
  }
  if (done) return <p className="mt-3 text-sm">Shared. <Link to="/app/feed" className="font-semibold text-accent underline">See it in the community</Link></p>
  return (
    <div className="mt-4 border-t border-line pt-3">
      {!open
        ? <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-semibold hover:bg-sunk"><Share2 size={14} /> Share to community</button>
        : <div className="space-y-2">
            <p className="text-xs text-muted">The feed shows numbers KellyOS works out again from the chart, with the dates, costs and a limits line. You only write the caption. Needs social mode on your profile.</p>
            <textarea value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={280} placeholder="What did you learn from this run? No tips, targets or links."
              aria-label="Caption" className="block min-h-16 w-full rounded-md border border-line bg-sunk px-3 py-2 text-sm" />
            <label className="flex flex-wrap items-center gap-2 text-sm">Post in
              <select value={room} onChange={(e) => setRoom(e.target.value)} className="min-h-10 rounded-md border border-line bg-panel px-2 text-sm">
                <option value="strategies">#Strategies</option>
                <option value={`stock:${bt.symbol}`}>#${ticker(bt.symbol)} room</option>
                <option value={bt.currency === 'INR' ? 'india' : 'us'}>#{bt.currency === 'INR' ? 'India' : 'US'}</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withCode} onChange={(e) => setWithCode(e.target.checked)} /> Include the script, so others can test it themselves</label>
            <div className="flex gap-2">
              <button onClick={share} disabled={busy} className="flex items-center gap-1.5 rounded-md main-action px-3 py-2 text-sm font-bold"><Share2 size={14} />{busy ? 'Checking the run…' : 'Share'}</button>
              <button onClick={() => setOpen(false)} className="rounded-md border border-line px-3 py-2 text-sm font-semibold hover:bg-sunk">Cancel</button>
            </div>
          </div>}
    </div>
  )
}