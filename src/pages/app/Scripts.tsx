import { motion } from 'motion/react'
import { FlaskConical, Play, Plus, Save, Square, Trash2 } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Bar, type Script } from '../../lib/api'
import { fmt, fmtSigned, pct, ticker, tone } from '../../lib/money'
import { rise, stagger } from '../../lib/motion'
import { SymbolSearch } from '../../components/app/SymbolSearch'
import { toast } from '../../components/app/Toast'

const Editor = lazy(() => import('../../components/app/CodeEditor'))

const TEMPLATES: Record<string, string> = {
  'SMA crossover': `// Buy when the fast average crosses above the slow one, sell when it crosses below.
// ctx: price, closes[], position {qty, avg}, cash, state{}, buy(qty), sell(qty), log(...)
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
interface BT { trades: { time: number; side: string; qty: number; price: number; pnl?: number }[]; final: { value: number }; start: number; buyHold: number; currency: string }

const INTERVALS = [15, 30, 60] as const
const MAX_ORDERS = 25

export function Scripts() {
  const [list, setList] = useState<Script[]>([])
  const [cur, setCur] = useState<Partial<Script>>({ name: 'SMA crossover', symbol: 'RELIANCE.NS', code: TEMPLATES['SMA crossover'] })
  const [running, setRunning] = useState(false)
  const [every, setEvery] = useState<(typeof INTERVALS)[number]>(30)
  const [logs, setLogs] = useState<Log[]>([])
  const [bt, setBt] = useState<BT | null>(null)
  const [testing, setTesting] = useState(false)
  const worker = useRef<Worker | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const closes = useRef<number[]>([])
  const sent = useRef(0)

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
    if (timer.current) clearInterval(timer.current)
    timer.current = null
    worker.current?.terminate()
    worker.current = null
    setRunning(false)
  }

  // Ask the worker for a decision, with a hard 1.5s timeout so a runaway loop can't freeze anything.
  const ask = (w: Worker, msg: unknown) => new Promise<{ type: string; orders?: { side: 'BUY' | 'SELL'; qty: number }[]; logs?: string[]; message?: string }>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Script took longer than 1.5s and was stopped.')), 1500)
    w.onmessage = (e) => { clearTimeout(t); resolve(e.data) }
    w.postMessage(msg)
  })

  const start = async () => {
    const symbol = cur.symbol ?? 'RELIANCE.NS'
    setLogs([])
    sent.current = 0
    const w = newWorker()
    worker.current = w
    try {
      const r = await ask(w, { type: 'init', code: cur.code })
      if (r.type === 'error') throw new Error(r.message)
      const { bars } = await api.chart(symbol, '1D')
      closes.current = bars.map((b) => b.close)
      setRunning(true)
      log(`Started on ${ticker(symbol)} · checking every ${every}s with demo money. Max ${MAX_ORDERS} orders this run.`)
      const tick = async () => {
        if (!worker.current) return
        try {
          const [{ quotes }, pf] = await Promise.all([api.quotes([symbol]), api.portfolio()])
          const q = quotes[0]
          if (!q) return log('No live price right now.', 'err')
          closes.current = [...closes.current.slice(-499), q.price]
          const h = pf.holdings.find((x) => x.symbol === q.symbol)
          const cash = pf.funds.find((f) => f.currency === q.currency)?.cash ?? 0
          const res = await ask(worker.current, { type: 'tick', tick: { price: q.price, time: q.time, closes: closes.current, position: { qty: h?.qty ?? 0, avg: h?.avg_price ?? 0 }, cash, marketOpen: q.marketOpen } })
          if (res.type === 'error') throw new Error(res.message)
          res.logs?.forEach((l) => log(l))
          for (const o of res.orders ?? []) {
            if (sent.current >= MAX_ORDERS) { log(`Order limit (${MAX_ORDERS}) reached. Stopping.`, 'err'); stop(); return }
            sent.current++
            try {
              const { order } = await api.place({ symbol: q.symbol, side: o.side, type: 'MARKET', qty: Math.min(o.qty, 10_000), source: 'script' })
              log(`${o.side} ${order.qty} ${ticker(q.symbol)} → ${order.status}${order.fill_price ? ` at ${fmt(order.fill_price, q.currency)}` : order.note ? ` (${order.note})` : ''}`, 'trade')
              window.dispatchEvent(new Event('portfolio-changed'))
            } catch (e) { log(`${o.side} rejected: ${(e as Error).message}`, 'err') }
          }
        } catch (e) { log((e as Error).message, 'err'); if ((e as Error).message.includes('stopped')) stop() }
      }
      await tick()
      timer.current = setInterval(tick, every * 1000)
    } catch (e) {
      log((e as Error).message, 'err')
      stop()
    }
  }

  const backtest = async () => {
    const symbol = cur.symbol ?? 'RELIANCE.NS'
    setTesting(true); setBt(null)
    const w = newWorker()
    try {
      const [{ bars }, { quotes }] = await Promise.all([api.chart(symbol, '1Y'), api.quotes([symbol])])
      const currency = quotes[0]?.currency ?? 'INR'
      const start = currency === 'INR' ? 1_000_000 : 10_000
      const res = await new Promise<{ type: string; trades: BT['trades']; final: BT['final']; logs: string[]; message?: string }>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Backtest took longer than 10s and was stopped.')), 10_000)
        w.onmessage = (e) => { clearTimeout(t); resolve(e.data) }
        w.postMessage({ type: 'backtest', code: cur.code, bars: bars.map((b: Bar) => ({ time: b.time, close: b.close })), cash: start, currency })
      })
      if (res.type === 'error') throw new Error(res.message)
      const buyHold = bars.length > 1 ? ((bars[bars.length - 1].close - bars[0].close) / bars[0].close) * 100 : 0
      setBt({ trades: res.trades, final: res.final, start, buyHold, currency })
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
          <h1 className="font-display text-3xl font-semibold">Strategy scripts</h1>
          <p className="text-sm text-muted">Backtest JavaScript strategies, then run them on market prices with virtual money while this tab is open.</p>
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
                className="min-w-40 flex-1 rounded-md border border-transparent px-2 py-1.5 text-sm font-semibold outline-none hover:border-line focus:border-accent" />
              <div className="w-56"><SymbolSearch placeholder={`Symbol: ${ticker(cur.symbol ?? '')}`} onPick={(r) => setCur({ ...cur, symbol: r.symbol })} /></div>
              <select value={every} onChange={(e) => setEvery(Number(e.target.value) as 15)} disabled={running} aria-label="Check interval"
                className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
                {INTERVALS.map((s) => <option key={s} value={s}>every {s}s</option>)}
              </select>
              <button onClick={save} className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-semibold hover:bg-sunk"><Save size={14} />Save</button>
              <button onClick={backtest} disabled={testing || running} className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-semibold hover:bg-sunk disabled:opacity-50">
                <FlaskConical size={14} />{testing ? 'Testing...' : 'Backtest 1Y'}</button>
              {running
                ? <button onClick={() => { stop(); log('Stopped by you.') }} className="flex items-center gap-1.5 rounded-md bg-down px-3 py-2 text-sm font-bold text-white"><Square size={13} />Stop</button>
                : <button onClick={start} className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-sm font-bold text-white"><Play size={13} />Run live</button>}
            </div>
            <Suspense fallback={<div className="h-[380px] animate-pulse bg-sunk" />}>
              <Editor value={cur.code ?? ''} onChange={(code) => setCur((c) => ({ ...c, code }))} readOnly={running} />
            </Suspense>
          </section>

          {bt && (
            <section className="card p-4">
              <h2 className="text-sm font-semibold">Backtest · {ticker(cur.symbol ?? '')} · last 1 year (daily closes)</h2>
              <dl className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
                <div><dt className="text-xs text-muted">Strategy return</dt><dd className={`num text-lg font-bold ${tone(ret)}`}>{pct(ret)}</dd></div>
                <div><dt className="text-xs text-muted">Buy & hold</dt><dd className={`num text-lg font-bold ${tone(bt.buyHold)}`}>{pct(bt.buyHold)}</dd></div>
                <div><dt className="text-xs text-muted">Final value</dt><dd className="num text-lg font-bold">{fmt(bt.final.value, bt.currency, 0)}</dd></div>
                <div><dt className="text-xs text-muted">Trades</dt><dd className="num text-lg font-bold">{bt.trades.length}</dd></div>
                <div><dt className="text-xs text-muted">Win rate</dt><dd className="num text-lg font-bold">{closed.length ? `${Math.round((wins / closed.length) * 100)}%` : '—'}</dd></div>
              </dl>
              {bt.trades.length > 0 && (
                <ul className="mt-3 max-h-40 space-y-1 overflow-auto border-t border-line pt-3 text-xs">
                  {bt.trades.map((t, i) => (
                    <li key={i} className="num flex gap-3">
                      <span className="text-muted">{new Date(t.time * 1000).toLocaleDateString('en-IN')}</span>
                      <b className={t.side === 'BUY' ? 'text-accent' : 'text-down'}>{t.side}</b>
                      <span>{t.qty} @ {fmt(t.price, bt.currency)}</span>
                      {t.pnl != null && <span className={tone(t.pnl)}>{fmtSigned(t.pnl, bt.currency)}</span>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] text-muted">Past results don't predict future returns. Fills at daily closes with simple costs; real fills slip.</p>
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
