import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DUR, EASE, EASE_EXIT } from '../../lib/motion'

type Kind = 'ok' | 'err' | 'info' | 'fill'
interface T { id: number; kind: Kind; text: string; side?: 'BUY' | 'SELL' }
let push: (t: Omit<T, 'id'>) => void = () => {}
let n = 0

// eslint-disable-next-line react-refresh/only-export-components
export const toast = {
  ok: (text: string) => push({ kind: 'ok', text }),
  err: (text: string) => push({ kind: 'err', text }),
  info: (text: string) => push({ kind: 'info', text }),
  /** An order that filled: a small trade ticket with a drawn check and a "FILLED" stamp. */
  fill: (text: string, side: 'BUY' | 'SELL') => push({ kind: 'fill', text, side }),
}

const ICON = { ok: CircleCheck, err: CircleAlert, info: Info }
const TONE = { ok: 'text-up', err: 'text-down', info: 'text-accent' }

function FillTicket({ text, side }: { text: string; side: 'BUY' | 'SELL' }) {
  const reduce = useReducedMotion()
  const draw = (delay: number) => reduce ? {} : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { delay, duration: 0.35, ease: EASE } }
  return (
    <>
      <svg width={22} height={22} viewBox="0 0 22 22" aria-hidden className="mt-px shrink-0 text-up">
        <motion.circle cx={11} cy={11} r={9.5} fill="none" stroke="currentColor" strokeWidth={1.8} {...draw(0)} />
        <motion.path d="M6.5 11.4l3 3 6-6.4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...draw(0.28)} />
      </svg>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-muted">{side === 'BUY' ? 'Buy order' : 'Sell order'}</span>
        <span className="block">{text}</span>
      </span>
      <motion.span aria-hidden
        className="ml-1 shrink-0 self-center rounded-sm border-2 border-up px-1.5 py-0.5 text-[0.7rem] font-black tracking-[0.12em] text-up"
        initial={reduce ? false : { opacity: 0, scale: 1.6, rotate: -14 }} animate={{ opacity: 1, scale: 1, rotate: -6 }}
        transition={{ delay: reduce ? 0 : 0.5, type: 'spring', stiffness: 520, damping: 22 }}>
        FILLED
      </motion.span>
    </>
  )
}

export function Toaster() {
  const [list, setList] = useState<T[]>([])
  useEffect(() => {
    push = (t) => {
      const id = ++n
      setList((l) => [...l.slice(-3), { ...t, id }])
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), t.kind === 'err' || t.kind === 'fill' ? 6000 : 3800)
    }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {list.map((t) => {
          if (t.kind === 'fill') return (
            <motion.div key={t.id} layout
              initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: DUR.standard, ease: EASE } }}
              exit={{ opacity: 0, transition: { duration: DUR.quick, ease: EASE_EXIT } }}
              className="pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-lg border border-line bg-panel px-4 py-3 text-sm shadow-[0_6px_24px_rgba(0,0,0,0.08)]">
              <FillTicket text={t.text} side={t.side ?? 'BUY'} />
            </motion.div>
          )
          const Icon = ICON[t.kind]
          return (
            <motion.div key={t.id} layout
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0, transition: { duration: DUR.standard, ease: EASE } }}
              exit={{ opacity: 0, transition: { duration: DUR.quick, ease: EASE_EXIT } }}
              className="pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-lg border border-line bg-panel px-4 py-3 text-sm shadow-[0_6px_24px_rgba(0,0,0,0.08)]">
              <Icon size={17} className={`mt-px shrink-0 ${TONE[t.kind]}`} />
              <span>{t.text}</span>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
