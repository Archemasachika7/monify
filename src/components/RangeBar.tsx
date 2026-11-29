import { motion } from 'motion/react'
import { EASE } from '../lib/motion'

// Low ── ▲ ── High, the way broker apps show today's and the 52-week range.
export function RangeBar({ label, low, high, value, fmt }: {
  label: string; low: number; high: number; value: number; fmt: (v: number) => string
}) {
  const pct = high > low ? Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100)) : 50
  return (
    <div>
      <div className="flex justify-between text-xs text-muted">
        <span>{label} low</span><span>{label} high</span>
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <span className="num w-24 text-sm font-medium">{fmt(low)}</span>
        <div className="relative h-1 flex-1 rounded-full bg-line">
          <motion.span
            initial={{ left: '0%', opacity: 0 }} animate={{ left: `${pct}%`, opacity: 1 }} transition={{ duration: 0.5, ease: EASE }}
            className="absolute top-1/2 size-0 -translate-x-1/2 -translate-y-[2px] border-x-[5px] border-b-[7px] border-x-transparent border-b-ink"
            aria-hidden
          />
        </div>
        <span className="num w-24 text-right text-sm font-medium">{fmt(high)}</span>
      </div>
    </div>
  )
}
