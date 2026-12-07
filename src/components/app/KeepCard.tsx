import { AnimatePresence, motion } from 'motion/react'
import { useId, useMemo, useState } from 'react'
import { keep, RATES, type Fill } from '../../lib/keep'
import { fmt, fmtSigned, tone } from '../../lib/money'
import { DUR, EASE, EASE_EXIT } from '../../lib/motion'

const SLABS = [0, 0.05, 0.1, 0.2, 0.3] as const


/**
 * "What you'd actually keep": gross profit, then each Indian charge and tax with a one-line reason.
 * Uses src/lib/keep.ts, the same rules as the Rust engine.
 */
export function KeepCard({ fills, heading = 'What you’d actually keep', intro, empty }: {
  fills: Fill[]; heading?: string; intro: string; empty: string
}) {
  const [slab, setSlab] = useState<number>(RATES.defaultSlab)
  const [open, setOpen] = useState(false)
  const r = useMemo(() => keep(fills, { slab }), [fills, slab])
  const id = useId()
  const hasIntraday = r.sales.some((s) => s.bucket === 'intraday')
  const keptShare = r.gross > 0 ? Math.round((r.kept / r.gross) * 100) : null

  return (
    <section className="card p-4" aria-labelledby={`${id}-h`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-h`} className="section-title">{heading}</h2>
        <span className="text-xs text-muted">Indian rates checked {new Date(RATES.checked).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
      </div>
      <p className="mt-1 text-sm text-muted">{intro}</p>

      {!r.sales.length ? (
        <p className="mt-4 text-sm text-muted">{empty}</p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line sm:grid-cols-4">
            <Stat label={r.gross < 0 ? 'Gross loss' : 'Gross profit'}value={fmtSigned(r.gross, 'INR')} cls={tone(r.gross)} />
            <Stat label="Charges" value={`−${fmt(r.chargesTotal, 'INR')}`} />
            <Stat label="Tax" value={`−${fmt(r.taxTotal, 'INR')}`} />
            <Stat label="You keep" value={fmtSigned(r.kept, 'INR')} cls={`${tone(r.kept)} font-semibold`} note={keptShare != null ? `${keptShare}% of the gross` : undefined} />
          </dl>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button type="button" aria-expanded={open} aria-controls={`${id}-lines`} onClick={() => setOpen(!open)}
              className="min-h-10 rounded-md px-2 text-sm font-semibold text-accent hover:underline">
              {open ? 'Hide the breakdown' : 'Show each charge and tax'}
            </button>
            {hasIntraday && (
              <label className="flex items-center gap-2 text-xs text-muted">
                Your income-tax slab
                <select value={slab} onChange={(e) => setSlab(Number(e.target.value))} className="min-h-9 rounded-md border border-line bg-panel px-2 text-sm text-ink">
                  {SLABS.map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
                </select>
              </label>
            )}
          </div>

          <AnimatePresence initial={false}>
            {open && (
              <motion.div id={`${id}-lines`} key="lines" className="overflow-hidden"
                initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: DUR.quick + 0.05, ease: EASE } }}
                exit={{ height: 0, opacity: 0, transition: { duration: DUR.quick, ease: EASE_EXIT } }}>
                <ul className="mt-2 divide-y divide-line text-sm">
                  {[...r.charges, ...r.tax].filter((l) => l.amount > 0.004).map((l) => (
                    <li key={l.key} className="flex items-start justify-between gap-4 py-2">
                      <div className="min-w-0"><span className="font-medium">{l.label}</span><span className="block text-xs text-muted">{l.why}</span></div>
                      <span className="num shrink-0">−{fmt(l.amount, 'INR')}</span>
                    </li>
                  ))}
                </ul>
                {r.unusedLoss > 0 && <p className="mt-2 text-xs text-muted">Losses of {fmt(r.unusedLoss, 'INR')} could not reduce this tax. In a real return some can be carried forward; this estimate does not.</p>}
              </motion.div>
            )}
          </AnimatePresence>
          <p className="mt-3 text-xs text-muted">An estimate with practice money, using a typical discount broker’s fees. Your broker’s fees and your own tax can differ. Not tax advice. US stocks are not included.</p>
        </>
      )}
    </section>
  )
}

function Stat({ label, value, cls = '', note }: { label: string; value: string; cls?: string; note?: string }) {
  return (
    <div className="bg-panel px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`num text-base ${cls}`}>{value}</dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  )
}
