import { motion } from 'motion/react'
import { Bot } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Order } from '../../lib/api'
import { fmt, fmtSigned, ticker, tone } from '../../lib/money'
import { DUR, EASE, rise, stagger } from '../../lib/motion'
import { usePoll } from '../../lib/usePoll'
import { SymbolAvatar } from '../../components/app/Spark'
import { toast } from '../../components/app/Toast'

const TABS = [['open', 'Open'], ['done', 'Closed'], ['all', 'All']] as const
const STATUS: Record<Order['status'], string> = {
  OPEN: 'bg-warn-soft text-warn', FILLED: 'bg-up-soft text-up', CANCELLED: 'bg-sunk text-muted', REJECTED: 'bg-down-soft text-down',
}

export function Orders() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('open')
  const { data, reload } = usePoll(() => api.orders(), 10_000)
  const all = data?.orders ?? []
  const rows = all.filter((o) => (tab === 'open' ? o.status === 'OPEN' : tab === 'done' ? o.status !== 'OPEN' : true))

  const cancel = async (id: number) => {
    try { await api.cancel(id); toast.ok('Order cancelled.'); reload() } catch (e) { toast.err((e as Error).message) }
  }

  return (
    <motion.div variants={stagger(2, 0.06)} initial="hidden" animate="show" className="space-y-4">
      <motion.div variants={rise} className="flex items-end justify-between">
        <div>
          <h1 className="page-title">Orders</h1>
          <p className="text-sm text-muted">Open orders are checked against live prices every few seconds while you are here.</p>
        </div>
      </motion.div>

      <motion.section variants={rise} className="card overflow-hidden">
        <div className="flex gap-6 border-b border-line px-4" role="tablist" aria-label="Orders to show">
          {TABS.map(([k, label]) => {
            const n = k === 'open' ? all.filter((o) => o.status === 'OPEN').length : k === 'done' ? all.filter((o) => o.status !== 'OPEN').length : all.length
            return (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`relative py-3 text-sm font-semibold ${tab === k ? 'text-accent' : 'text-muted hover:text-ink'}`}>
                {label} <span className="num text-xs">({n})</span>
                {tab === k && <motion.span layoutId="otab" className="absolute inset-x-0 -bottom-px h-0.5 bg-accent" transition={{ duration: DUR.standard, ease: EASE }} />}
              </button>
            )
          })}
        </div>

        <ul className="divide-y divide-line md:hidden">
          {rows.map((o) => (
            <li key={o.id} className="px-4 py-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <SymbolAvatar symbol={o.symbol} size={28} />
                <span className="min-w-0 flex-1"><b className={o.side === 'BUY' ? 'text-accent' : 'text-down'}>{o.side}</b> <Link to={`/app/stock/${encodeURIComponent(o.symbol)}`} className="font-semibold wrap-anywhere hover:underline">{ticker(o.symbol)}</Link></span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${STATUS[o.status]}`}>{o.status === 'OPEN' && o.note ? 'AMO' : o.status}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="num">{o.qty} × {o.fill_price ? fmt(o.fill_price, o.currency) : o.limit_price ? `${fmt(o.limit_price, o.currency)} lim` : 'market'}</span>
                {o.pnl != null && <span className={`num font-medium ${tone(o.pnl)}`}>P&L {fmtSigned(o.pnl, o.currency)}</span>}
              </div>
              <div className="mt-1 flex items-center justify-between gap-3 text-xs text-muted">
                <span>{o.type}{o.source === 'script' ? ', script' : o.source === 'mcp' ? ', AI' : ''}, <span className="num">{new Date(o.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span>
                {o.status === 'OPEN' && <button onClick={() => cancel(o.id)} aria-label={`Cancel ${ticker(o.symbol)} order`} className="-my-2 min-h-11 px-2 text-sm font-semibold text-ink hover:text-down">Cancel</button>}
              </div>
              {o.note && <p className="mt-1 text-xs text-muted">{o.note}</p>}
            </li>
          ))}
        </ul>

        <div className="overflow-x-auto">
          <table className="hidden w-full min-w-[720px] text-sm md:table">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-medium">Time</th><th className="px-2 py-2 font-medium">Stock</th><th className="px-2 py-2 font-medium">Type</th>
                <th className="px-2 py-2 text-right font-medium">Qty</th><th className="px-2 py-2 text-right font-medium">Price</th>
                <th className="px-2 py-2 text-right font-medium">P&L</th><th className="px-2 py-2 font-medium">Status</th><th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-b border-line last:border-b-0 hover:bg-sunk">
                  <td className="num whitespace-nowrap px-4 py-3 text-xs text-muted">{new Date(o.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                  <td className="px-2 py-3">
                    <span className="mr-2.5 inline-block align-middle"><SymbolAvatar symbol={o.symbol} size={28} /></span>
                    <Link to={`/app/stock/${encodeURIComponent(o.symbol)}`} className="font-semibold hover:text-accent">{ticker(o.symbol)}</Link>
                    {o.source === 'script' && <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-accent-soft px-1 text-[10px] font-semibold text-accent"><Bot size={10} />script</span>}
                    {o.source === 'mcp' && <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-accent-soft px-1 text-[10px] font-semibold text-accent"><Bot size={10} />AI</span>}
                  </td>
                  <td className="px-2 py-3"><b className={o.side === 'BUY' ? 'text-accent' : 'text-down'}>{o.side}</b> <span className="text-xs text-muted">{o.type}</span></td>
                  <td className="num px-2 py-3 text-right">{o.qty}</td>
                  <td className="num px-2 py-3 text-right">{o.fill_price ? fmt(o.fill_price, o.currency) : o.limit_price ? `${fmt(o.limit_price, o.currency)} lim` : 'market'}</td>
                  <td className={`num px-2 py-3 text-right font-medium ${o.pnl != null ? tone(o.pnl) : 'text-muted'}`}>{o.pnl != null ? fmtSigned(o.pnl, o.currency) : '—'}</td>
                  <td className="px-2 py-3">
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS[o.status]}`}>{o.status === 'OPEN' && o.note ? 'AMO' : o.status}</span>
                    {o.note && <span className="mt-0.5 block max-w-56 text-[11px] text-muted">{o.note}</span>}
                  </td>
                  <td className="px-4 py-3 text-right">{o.status === 'OPEN' && <button onClick={() => cancel(o.id)} className="min-h-8 rounded-md px-2 text-xs font-semibold text-muted hover:bg-panel hover:text-down">Cancel</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && !rows.length && <p className="px-4 py-12 text-center text-sm text-muted">{tab === 'open' ? 'No open orders.' : 'No orders yet.'} <Link to="/app" className="font-semibold text-accent">Find a stock to trade</Link></p>}
          {!data && <p className="px-4 py-12 text-center text-sm text-muted">Loading orders...</p>}
        </div>
      </motion.section>
    </motion.div>
  )
}
