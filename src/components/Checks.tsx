import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { Mark, Status } from '../lib/types'
import { DUR, EASE, EASE_EXIT } from '../lib/motion'

// Plain words instead of pass/fail codes.
const CHIP: Record<Status, { label: string; cls: string }> = {
  pass: { label: 'Positive', cls: 'bg-up-soft text-up' },
  fail: { label: 'Negative', cls: 'bg-down-soft text-down' },
  flag: { label: 'Caution', cls: 'bg-warn-soft text-warn' },
  info: { label: 'Info', cls: 'bg-sunk text-muted' },
  'n/a': { label: 'No data', cls: 'bg-sunk text-muted' },
}

const GROUPS = [
  { title: 'Big-player footprints', hint: 'Where HFTs, dealers and institutions leave tracks', test: (id: string) => /^M[1-7]$/.test(id) },
  { title: 'Winning setups', hint: 'Patterns profitable retail traders actually trade', test: (id: string) => /^M(8|9|1[0-9])$/.test(id) },
  { title: 'Risk checks', hint: 'Plan, costs, stops and market mood', test: (id: string) => id.startsWith('R') },
]

const EVIDENCE: Record<string, string> = { A: 'Strong evidence', B: 'Exchange data', C: 'Rule of thumb' }

export function Checks({ marks }: { marks: Mark[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const count = (s: Status) => marks.filter((m) => m.status === s).length

  return (
    <section className="card">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">Checks</h2>
        <div className="flex gap-1.5 text-xs">
          {(['pass', 'flag', 'fail'] as const).map((s) => (
            <span key={s} className={`num rounded px-2 py-0.5 font-medium ${CHIP[s].cls}`}>{count(s)} {CHIP[s].label.toLowerCase()}</span>
          ))}
        </div>
      </header>

      {GROUPS.map((g) => {
        const rows = marks.filter((m) => g.test(m.id))
        if (!rows.length) return null
        return (
          <div key={g.title} className="border-b border-line last:border-b-0">
            <div className="bg-sunk px-4 py-2">
              <p className="text-xs font-semibold">{g.title}</p>
              <p className="text-[11px] text-muted">{g.hint}</p>
            </div>
            <ul>
              {rows.map((m) => {
                const on = open === m.id
                return (
                  <li key={m.id} className="border-t border-line first:border-t-0">
                    <button onClick={() => setOpen(on ? null : m.id)} aria-expanded={on}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-sunk">
                      <span className="flex-1">{m.name}</span>
                      <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${CHIP[m.status].cls}`}>{CHIP[m.status].label}</span>
                      <motion.span animate={{ rotate: on ? 180 : 0 }} transition={{ duration: DUR.quick }} className="text-muted">
                        <ChevronDown size={15} />
                      </motion.span>
                    </button>
                    <AnimatePresence initial={false}>
                      {on && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1, transition: { duration: DUR.standard, ease: EASE } }}
                          exit={{ height: 0, opacity: 0, transition: { duration: DUR.quick, ease: EASE_EXIT } }}
                          className="overflow-hidden">
                          <p className="px-4 pb-3 text-sm leading-relaxed text-muted">
                            {m.detail}
                            <span className="mt-1 block text-[11px]">{m.id} · {EVIDENCE[m.evidence] ?? m.evidence}</span>
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </section>
  )
}
