import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DUR, EASE, EASE_EXIT } from '../../lib/motion'

type Kind = 'ok' | 'err' | 'info'
interface T { id: number; kind: Kind; text: string }
let push: (t: Omit<T, 'id'>) => void = () => {}
let n = 0

// eslint-disable-next-line react-refresh/only-export-components
export const toast = {
  ok: (text: string) => push({ kind: 'ok', text }),
  err: (text: string) => push({ kind: 'err', text }),
  info: (text: string) => push({ kind: 'info', text }),
}

const ICON = { ok: CircleCheck, err: CircleAlert, info: Info }
const TONE = { ok: 'text-up', err: 'text-down', info: 'text-accent' }

export function Toaster() {
  const [list, setList] = useState<T[]>([])
  useEffect(() => {
    push = (t) => {
      const id = ++n
      setList((l) => [...l.slice(-3), { ...t, id }])
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), t.kind === 'err' ? 6000 : 3800)
    }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {list.map((t) => {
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
