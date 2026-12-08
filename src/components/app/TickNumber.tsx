import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { EASE } from '../../lib/motion'

// A live number that "ticks" when its value changes: only the characters that changed roll
// (up for a rise, down for a fall) and a flat up/down tint flashes behind the number once.
// The first render and reduced-motion users get a plain number with no roll and no flash.

export function TickNumber({ value, format, className = '' }: {
  value: number
  format: (v: number) => string
  className?: string
}) {
  const reduce = useReducedMotion()
  const prev = useRef(value)
  const [move, setMove] = useState<{ dir: 1 | -1; n: number } | null>(null)

  useEffect(() => {
    if (value === prev.current) return
    const dir = value > prev.current ? 1 : -1
    prev.current = value
    if (!reduce) setMove((m) => ({ dir, n: (m?.n ?? 0) + 1 }))
  }, [value, reduce])

  const text = format(value)
  const dir = move?.dir ?? 1

  return (
    <span className={`num relative inline-flex whitespace-pre ${className}`}>
      {move && (
        <span key={move.n} aria-hidden
          className={`tick-flash pointer-events-none absolute -inset-x-1 -inset-y-0.5 rounded ${dir > 0 ? 'tick-flash-up' : 'tick-flash-down'}`} />
      )}
      <span className="sr-only">{text}</span>
      <span aria-hidden className="relative inline-flex">
        {[...text].map((ch, i) => (
          // Key by position from the right, so adding a digit on the left does not roll every digit.
          <span key={text.length - i} className="relative inline-block overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={ch} className="inline-block"
                initial={{ y: dir > 0 ? '0.9em' : '-0.9em', opacity: 0 }}
                animate={{ y: 0, opacity: 1, transition: { duration: 0.32, ease: EASE } }}
                exit={{ y: dir > 0 ? '-0.9em' : '0.9em', opacity: 0, transition: { duration: 0.2, ease: EASE } }}>
                {ch}
              </motion.span>
            </AnimatePresence>
          </span>
        ))}
      </span>
    </span>
  )
}
