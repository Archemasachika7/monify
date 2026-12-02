import { motion } from 'motion/react'

const OUT = [0.23, 1, 0.32, 1] as const

/** Looping lines made from math. They do not copy any real note. */
const LOOPS = Array.from({ length: 6 }, (_, ring) => {
  const turn = (ring / 6) * Math.PI * 2
  const points = Array.from({ length: 73 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2
    const r = 17 * (1 + 0.2 * Math.sin(a * 6 + turn))
    return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
})

/** An original practice note, centered on 0, 0. It uses none of a real note's design. */
export function Note() {
  return (
    <g>
      <rect x="-70" y="-33" width="140" height="66" rx="5" className="hand-note" />
      <rect x="-64" y="-27" width="128" height="54" rx="3" className="hand-note-line" />
      <g transform="translate(-34 0)" className="hand-note-line">{LOOPS.map((d) => <path key={d} d={d} />)}</g>
      <text x="26" y="7" textAnchor="middle" className="hand-note-value">500</text>
      <text x="26" y="20" textAnchor="middle" className="hand-note-word">PRACTICE</text>
    </g>
  )
}

const PALM = 'M140 218C164 204 190 208 212 220'
const FINGERS = ['M205 206C245 202 283 192 322 180', 'M208 216C250 213 290 206 333 197', 'M206 226C246 226 284 221 322 215', 'M198 236C232 238 262 235 294 231']
const THUMB = 'M152 206C172 188 194 174 222 170'

/** The hand without its thumb. Notes go between this and HandThumb, so the hand really holds them. */
export function HandBack() {
  return (
    <g>
      <path d="M-20 214 96 176 122 246-20 292Z" className="hand-sleeve" />
      <path d="M86 178 104 172 130 246 111 251Z" className="hand-cuff" />
      {FINGERS.map((d) => <path key={d} d={d} className="hand-edge" strokeWidth="27" />)}
      <path d={PALM} className="hand-edge" strokeWidth="70" />
      {FINGERS.map((d) => (
        <g key={d}>
          <path d={d} className="hand-edge" strokeWidth="27" />
          <path d={d} className="hand-skin" strokeWidth="21" />
        </g>
      ))}
      {/* The palm covers the lines where the fingers join it. */}
      <path d={PALM} className="hand-skin" strokeWidth="64" />
    </g>
  )
}

export function HandThumb() {
  return (
    <g>
      <path d={THUMB} className="hand-edge" strokeWidth="30" />
      <path d={THUMB} className="hand-skin" strokeWidth="24" />
    </g>
  )
}

const REST = { x: 226, y: 124, rotate: -7 }

/**
 * An open hand with one note above it. If the login details are wrong ("missed"), the note slips away and then returns.
 * Change the key to play the animation again.
 */
export function MoneyHand({ missed }: { missed: boolean }) {
  return (
    <svg viewBox="0 0 420 290" className="money-hand" aria-hidden>
      <motion.g
        initial={missed ? undefined : false}
        animate={missed ? { x: [0, 26, 30, 0], rotate: [0, -3, -3, 0] } : { x: 0, rotate: 0 }}
        transition={{ duration: 1.1, times: missed ? [0, 0.28, 0.6, 1] : undefined, ease: OUT }}
        style={{ originX: 0, originY: 1 }}>
        <HandBack />
        <motion.g
          initial={missed ? undefined : false}
          animate={missed
            ? { x: [REST.x, REST.x + 34, 520, 520, REST.x], y: [REST.y, REST.y - 28, -40, -60, REST.y], rotate: [REST.rotate, 10, 58, -40, REST.rotate], opacity: [1, 1, 0, 0, 1] }
            : { ...REST, opacity: 1 }}
          transition={missed ? { duration: 1.9, times: [0, 0.16, 0.42, 0.62, 1], ease: OUT } : { duration: 0.4, ease: OUT }}>
          <Note />
        </motion.g>
        <HandThumb />
      </motion.g>
    </svg>
  )
}
