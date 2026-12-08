import { useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

// Loading screen as a goal, not a spinner (goal-gradient effect): an ASCII candlestick chart
// builds itself left to right while a counter climbs toward 100. Bodies are '#', wicks '|', the
// empty grid is faint dots. Flat, no glow. Seeded, so every load draws the same chart.
//
// We cannot know how far one sign-in check has got, so progress eases toward 94 and never claims
// 100; the screen simply goes away when the account is ready. Reduced motion: whole chart, no count.

const COLS = 30, ROWS = 7

interface Candle { o: number; c: number; h: number; l: number }

function seeded(seed: number) {
  let s = seed
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 }
}

// A walk that leans upward and stays inside the 0..ROWS-1 band.
const TAPE: Candle[] = (() => {
  const rnd = seeded(7)
  const out: Candle[] = []
  let p = 1
  for (let i = 0; i < COLS; i++) {
    const drift = p > ROWS - 2 ? -1.1 : p < 1 ? 1.1 : 0.22
    const c = Math.max(0, Math.min(ROWS - 1, p + drift + (rnd() - 0.5) * 2.4))
    out.push({ o: p, c, h: Math.min(ROWS - 1, Math.max(p, c) + rnd() * 1.3), l: Math.max(0, Math.min(p, c) - rnd() * 1.3) })
    p = c
  }
  return out
})()

export function AsciiTape({ label }: { label: string }) {
  const reduce = useReducedMotion()
  const [pct, setPct] = useState(reduce ? 100 : 0)

  useEffect(() => {
    if (reduce) return
    const start = performance.now()
    let id = 0
    const tick = (now: number) => {
      setPct(94 * (1 - Math.exp(-(now - start) / 900)))
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [reduce])

  const shown = Math.round((pct / 100) * COLS)
  const rows = Array.from({ length: ROWS }, (_, r) => {
    const level = ROWS - 1 - r
    return TAPE.map((k, i) => {
      if (i >= shown) return <span key={i} className="opacity-10">·</span>
      const lo = Math.round(Math.min(k.o, k.c)), hi = Math.round(Math.max(k.o, k.c))
      if (level >= lo && level <= hi) return <span key={i} className={k.c >= k.o ? 'text-up' : 'text-down'}>#</span>
      if (level >= Math.round(k.l) && level <= Math.round(k.h)) return <span key={i} className="opacity-60">|</span>
      return <span key={i} className="opacity-20">·</span>
    })
  })

  return (
    <div className="grid min-h-dvh place-items-center bg-bg text-ink" role="status">
      <div className="flex flex-col items-start gap-3">
        <pre aria-hidden className="font-pixel select-none text-[22px] leading-[0.95] tracking-[0.18em]">
          {rows.map((cells, r) => <div key={r}>{cells}</div>)}
        </pre>
        <div className="flex w-full items-baseline justify-between gap-6">
          <p className="font-pixel text-lg text-muted">
            {label}<span aria-hidden className={reduce ? '' : 'ascii-blink'}>_</span>
          </p>
          {!reduce && <p aria-hidden className="font-pixel num text-5xl leading-none">{Math.round(pct)}</p>}
        </div>
      </div>
    </div>
  )
}
