import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { fmt, fmtSigned, pct, ticker, tone } from '../../lib/money'
import { DUR, EASE, rise, stagger } from '../../lib/motion'
import { usePoll } from '../../lib/usePoll'
import { LiveSpark, SymbolAvatar } from '../../components/app/Spark'
import { KeepCard } from '../../components/app/KeepCard'
import { ordersToFills } from '../../lib/keep'

export function Holdings() {
  const { data } = usePoll(() => api.portfolio(), 15_000)
  const [cur, setCur] = useState<'INR' | 'USD'>('INR')
  const fund = data?.funds.find((f) => f.currency === cur)
  const rows = (data?.holdings ?? []).filter((h) => h.currency === cur)
  const { data: orderList } = usePoll(() => api.orders(), 60_000)
  const [ifSold, setIfSold] = useState(false)
  const fills = useMemo(() => {
    const booked = ordersToFills(orderList?.orders ?? [])
    if (!ifSold) return booked
    // Sell every Indian holding now at its live price, to see the charges and tax that would apply.
    const now = Date.now()
    return [...booked, ...(data?.holdings ?? []).filter((h) => h.currency === 'INR' && h.qty > 0)
      .map((h) => ({ symbol: h.symbol, side: 'SELL' as const, qty: h.qty, price: h.ltp, time: now }))]
  }, [orderList, data, ifSold])

  return (
    <motion.div variants={stagger(3, 0.06)} initial="hidden" animate="show" className="space-y-4">
      <motion.div variants={rise} className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Holdings</h1>
          <p className="text-sm text-muted">Delivery holdings in your demo account, valued at live prices.</p>
          <Link to={`/app/terminal?tab=risk&currency=${cur}`} className="mt-1 inline-block text-sm font-semibold text-accent hover:underline">Analyze portfolio risk</Link>
        </div>
        <div className="flex rounded-lg bg-sunk p-0.5 text-sm font-semibold">
          {(['INR', 'USD'] as const).map((c) => (
            <button key={c} aria-pressed={cur === c} onClick={() => setCur(c)} className={`relative min-h-10 rounded px-4 ${cur === c ? 'text-ink' : 'text-muted'}`}>
              {cur === c && <motion.span layoutId="hcur" className="absolute inset-0 rounded-md border border-line bg-panel" transition={{ duration: DUR.standard, ease: EASE }} />}
              <span className="relative">{c === 'INR' ? 'India' : 'US'}</span>
            </button>
          ))}
        </div>
      </motion.div>

      {fund && (
        <motion.section variants={rise} className="card grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-4">
          <Cell label="Invested" value={fmt(fund.invested, cur)} />
          <Cell label="Current value" value={fmt(fund.current, cur)} />
          <Cell label="Unrealised P&L" value={fmtSigned(fund.current - fund.invested, cur)} cls={tone(fund.current - fund.invested)} />
          <Cell label="Booked P&L" value={fmtSigned(fund.realizedPnl, cur)} cls={tone(fund.realizedPnl)} />
        </motion.section>
      )}

      <motion.section variants={rise} className="card overflow-x-auto">
        <ul className="divide-y divide-line md:hidden">
          {rows.map((h) => (
            <li key={h.symbol} className="px-4 py-3 text-sm">
              <div className="flex items-center gap-3">
                <SymbolAvatar symbol={h.symbol} />
                <div className="min-w-0 flex-1">
                  <Link to={`/app/stock/${encodeURIComponent(h.symbol)}`} className="font-semibold wrap-anywhere hover:underline">{ticker(h.symbol)}</Link>
                  <span className="block truncate text-xs text-muted">{h.name}</span>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                <div><dt className="text-xs text-muted">Qty × avg. cost</dt><dd className="num">{h.qty} × {fmt(h.avg_price, cur)}</dd></div>
                <div className="text-right"><dt className="text-xs text-muted">LTP</dt><dd className="num">{fmt(h.ltp, cur)} <span className={tone(h.dayChangePct)}>{pct(h.dayChangePct)}</span></dd></div>
                <div><dt className="text-xs text-muted">Current value</dt><dd className="num">{fmt(h.current, cur)}</dd></div>
                <div className="text-right"><dt className="text-xs text-muted">P&L</dt><dd className={`num font-semibold ${tone(h.pnl)}`}>{fmtSigned(h.pnl, cur)} {pct(h.pnlPct)}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
        <table className="hidden w-full min-w-[640px] text-sm md:table">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="px-4 py-2 font-medium">Stock</th><th className="px-2 py-2 text-right font-medium">Qty</th>
              <th className="px-2 py-2 text-right font-medium">Avg. cost</th><th className="hidden px-2 py-2 font-medium md:table-cell">Today</th><th className="px-2 py-2 text-right font-medium">LTP</th>
              <th className="px-2 py-2 text-right font-medium">Current value</th><th className="px-4 py-2 text-right font-medium">P&L</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => (
              <tr key={h.symbol} className="border-b border-line last:border-b-0 hover:bg-sunk">
                <td className="px-4 py-3"><div className="flex items-center gap-3"><SymbolAvatar symbol={h.symbol} /><div className="min-w-0"><Link to={`/app/stock/${encodeURIComponent(h.symbol)}`} className="font-semibold hover:text-accent">{ticker(h.symbol)}</Link>
                  <span className="block max-w-52 truncate text-xs text-muted">{h.name}</span></div></div></td>
                <td className="num px-2 py-3 text-right">{h.qty}</td>
                <td className="num px-2 py-3 text-right">{fmt(h.avg_price, cur)}</td>
                <td className="hidden px-2 py-3 md:table-cell"><LiveSpark symbol={h.symbol} up={h.dayChangePct >= 0} width={72} height={24} /></td><td className="num px-2 py-3 text-right">{fmt(h.ltp, cur)}<span className={`block text-xs ${tone(h.dayChangePct)}`}>{pct(h.dayChangePct)}</span></td>
                <td className="num px-2 py-3 text-right">{fmt(h.current, cur)}</td>
                <td className={`num px-4 py-3 text-right font-semibold ${tone(h.pnl)}`}>{fmtSigned(h.pnl, cur)}<span className="block text-xs font-medium">{pct(h.pnlPct)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !rows.length && <p className="px-4 py-12 text-center text-sm text-muted">No {cur === 'INR' ? 'Indian' : 'US'} holdings yet. <Link to="/app" className="font-semibold text-accent">Find a stock</Link></p>}
        {!data && <p className="px-4 py-12 text-center text-sm text-muted">Loading holdings...</p>}
      </motion.section>

      {cur === 'INR' && (
        <motion.div variants={rise} className="space-y-2">
          <div className="flex rounded-lg bg-sunk p-0.5 text-sm font-semibold sm:w-fit" role="group" aria-label="Which trades to count">
            {([[false, 'Trades you closed'], [true, 'If you sold everything now']] as const).map(([v, label]) => (
              <button key={label} aria-pressed={ifSold === v} onClick={() => setIfSold(v)} className={`min-h-10 flex-1 rounded px-3 ${ifSold === v ? 'border border-line bg-panel text-ink' : 'text-muted'}`}>{label}</button>
            ))}
          </div>
          <KeepCard fills={fills}
            intro={ifSold ? 'Your closed trades plus a sale of every holding at today’s price, after charges and tax.' : 'Profit from the trades you closed, after Indian charges and tax, by how long you held each one.'}
            empty={ifSold ? 'No Indian trades or holdings yet.' : 'You have not sold any Indian shares yet. Try “If you sold everything now”.'} />
        </motion.div>
      )}
    </motion.div>
  )
}

function Cell({ label, value, cls = '' }: { label: string; value: string; cls?: string }) {
  return <div className="bg-panel p-4"><p className="text-xs text-muted">{label}</p><p className={`num mt-1 text-lg font-bold ${cls}`}>{value}</p></div>
}
