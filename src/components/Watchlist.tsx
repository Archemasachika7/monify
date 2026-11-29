import { motion } from 'motion/react'
import { FileUp, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Report } from '../lib/types'
import { dayChange, exchange, money, signed, upDown } from '../lib/format'
import { DUR, EASE } from '../lib/motion'
import { VerdictTag } from './VerdictBadge'

export type Item = { key: string; report: Report; demo: boolean }

export function Watchlist({ items, active, onPick, onImport }: {
  items: Item[]; active: string; onPick: (k: string) => void; onImport: () => void
}) {
  const [q, setQ] = useState('')
  const rows = useMemo(
    () => items.filter((i) => i.report.symbol.toLowerCase().includes(q.trim().toLowerCase())),
    [items, q],
  )

  return (
    <aside className="flex min-h-0 flex-col rounded-lg border border-line bg-panel lg:sticky lg:top-[7.5rem] lg:max-h-[calc(100dvh-5.5rem)]">
      <div className="border-b border-line p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Watchlist</h2>
          <span className="num text-xs text-muted">{items.length}</span>
        </div>
        <label className="mt-2.5 flex items-center gap-2 rounded-md border border-line bg-sunk px-2.5 py-1.5 focus-within:border-accent">
          <Search size={14} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search e.g. RELIANCE"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted" aria-label="Search watchlist" />
        </label>
      </div>

      <ul className="scroll-thin flex gap-2 overflow-x-auto p-2 lg:block lg:flex-1 lg:space-y-0.5 lg:overflow-y-auto lg:overflow-x-visible">
        {rows.map((i) => {
          const r = i.report
          const ch = dayChange(r)
          const on = active === i.key
          return (
            <li key={i.key} className="shrink-0 lg:shrink">
              <button onClick={() => onPick(i.key)}
                className="relative flex w-56 items-center gap-3 rounded-md px-3 py-2.5 text-left hover:bg-sunk lg:w-full">
                {on && <motion.span layoutId="watch-pill" className="absolute inset-0 rounded-md border border-accent/40 bg-accent-soft"
                  transition={{ duration: DUR.standard, ease: EASE }} />}
                <span className="relative min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{r.symbol}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                    {exchange(r)} <VerdictTag verdict={r.verdict} small />
                  </span>
                </span>
                <span className="relative text-right">
                  <span className="num block text-sm font-medium">{money(r, r.last_close)}</span>
                  <span className={`num mt-0.5 block text-[11px] font-medium ${upDown(ch.pct)}`}>{signed(ch.pct)}%</span>
                </span>
              </button>
            </li>
          )
        })}
        {!rows.length && <li className="px-3 py-6 text-center text-sm text-muted">No match for "{q}"</li>}
      </ul>

      <div className="border-t border-line p-2">
        <button onClick={onImport}
          className="flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-accent hover:bg-accent-soft">
          <FileUp size={15} /> Add report.json
        </button>
      </div>
    </aside>
  )
}
