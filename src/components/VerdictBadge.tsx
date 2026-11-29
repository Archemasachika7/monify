import { motion } from 'motion/react'
import { CircleCheck, CircleAlert, CircleX } from 'lucide-react'
import type { Verdict } from '../lib/types'

const VERDICT: Record<Verdict, { label: string; line: string; cls: string; soft: string; Icon: typeof CircleCheck }> = {
  GO: { label: 'Good setup', line: 'The checks line up. Follow the plan and the stop-loss.', cls: 'text-up', soft: 'bg-up-soft', Icon: CircleCheck },
  ADJUST: { label: 'Trade smaller', line: 'Some checks disagree. Cut the size or wait for a better entry.', cls: 'text-warn', soft: 'bg-warn-soft', Icon: CircleAlert },
  AVOID: { label: 'Skip this trade', line: 'The odds are against you here. Better to sit out.', cls: 'text-down', soft: 'bg-down-soft', Icon: CircleX },
}

export function VerdictTag({ verdict, small = false }: { verdict: Verdict; small?: boolean }) {
  const v = VERDICT[verdict]
  return (
    <span className={`rounded font-semibold ${v.soft} ${v.cls} ${small ? 'px-1.5 py-px text-[10px]' : 'px-2 py-0.5 text-xs'}`}>
      {small ? verdict : v.label}
    </span>
  )
}

// Big plain-language verdict with the reasons underneath.
// Success-style pop for GO, firm settle (no overshoot) for ADJUST / AVOID.
export function VerdictCard({ verdict, reasons }: { verdict: Verdict; reasons: string[] }) {
  const v = VERDICT[verdict]
  const go = verdict === 'GO'
  return (
    <section className={`rounded-lg border border-line ${v.soft} p-4`}>
      <motion.div
        key={verdict}
        initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={go ? { type: 'spring', bounce: 0.35, duration: 0.4 } : { duration: 0.28, ease: [0.2, 0, 0, 1] }}
        className={`flex items-center gap-2 ${v.cls}`}
      >
        <v.Icon size={22} strokeWidth={2} />
        <p className="text-lg font-bold">{v.label}</p>
        <span className="ml-auto text-[11px] font-semibold opacity-80">{verdict}</span>
      </motion.div>
      <p className="mt-1 text-sm">{v.line}</p>
      <ul className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm text-muted">
        {reasons.map((x) => <li key={x} className="leading-relaxed">• {x}</li>)}
      </ul>
    </section>
  )
}
