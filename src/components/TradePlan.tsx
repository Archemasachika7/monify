import { AnimatePresence, motion } from 'motion/react'
import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import type { Report } from '../lib/types'
import { money } from '../lib/format'
import { DUR, press } from '../lib/motion'

const INTENT: Record<string, string> = {
  swing: 'Swing', intraday: 'Intraday', positional: 'Positional', 'options-buy': 'Options buy', 'options-sell': 'Options sell',
}

// Laid out like a broker order window, but read-only: Monify never places orders.
export function TradePlan({ r }: { r: Report }) {
  const p = r.plan
  const [copied, setCopied] = useState(false)
  const intent = INTENT[r.intent] ?? r.intent

  if (!p) {
    return (
      <section className="card p-4">
        <h2 className="text-sm font-semibold">Trade plan</h2>
        <p className="mt-2 text-sm text-muted">No plan for {intent.toLowerCase()} on this report.</p>
      </section>
    )
  }

  const reward = p.targets[0] ? Math.abs(p.targets[0] - p.entry) : 0
  const rr = p.risk_per_share ? reward / p.risk_per_share : 0
  const text = [
    `${r.symbol} ${intent} plan (${r.verdict})`,
    `Qty ${p.qty} @ ${money(r, p.entry)}`,
    `Stop-loss ${money(r, p.stop)}`,
    ...p.targets.map((t, i) => `Target ${i + 1}: ${money(r, t)}`),
    `Max loss ${money(r, p.risk_total, 0)}`,
  ].join('\n')

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* clipboard blocked */ }
  }

  return (
    <section className="overflow-hidden card">
      <header className="flex items-center justify-between border-b border-line bg-sunk px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Trade plan</h2>
          <p className="text-xs text-muted">{intent}{p.size_multiplier && p.size_multiplier < 1 ? ` · size cut to ${p.size_multiplier}x` : ''}</p>
        </div>
        <span className="rounded border border-line bg-panel px-2 py-0.5 text-[11px] font-medium text-muted">Read-only</span>
      </header>

      <div className="grid grid-cols-2 gap-3 p-4">
        <Field label="Quantity" value={p.qty.toLocaleString('en-IN')} />
        <Field label="Entry price" value={money(r, p.entry)} />
        <Field label="Stop-loss" value={money(r, p.stop)} tone="text-down" />
        <Field label="Risk : reward" value={rr ? `1 : ${rr.toFixed(1)}` : '—'} />
      </div>

      <div className="px-4">
        <p className="text-xs text-muted">Targets</p>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {p.targets.map((t, i) => (
            <div key={i} className="rounded-md bg-up-soft px-2 py-1.5 text-center">
              <p className="text-[10px] font-medium text-up">T{i + 1} · {i + 1}R</p>
              <p className="num text-sm font-semibold text-up">{money(r, t)}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-line px-4 py-3 text-sm">
        <span className="text-muted">Max loss if stop hits</span>
        <span className="num font-semibold text-down">{money(r, p.risk_total, 0)}</span>
      </div>

      <div className="px-4 pb-4">
        <motion.button {...press} onClick={copy}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-white">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={copied ? 'ok' : 'copy'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
              transition={{ duration: DUR.quick }} className="flex items-center gap-2">
              {copied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy plan</>}
            </motion.span>
          </AnimatePresence>
        </motion.button>
        <p className="mt-2 text-center text-[11px] text-muted">Paste it into your broker app. {p.basis}.</p>
      </div>
    </section>
  )
}

function Field({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`num mt-1 rounded-md border border-line px-2.5 py-1.5 text-sm font-semibold ${tone}`}>{value}</p>
    </div>
  )
}
