import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { load, parseAnswer, randInt, rng, newSeed, save } from '../../lib/gym'
import { EASE } from '../../lib/motion'

// Timed arithmetic, the way trading-firm screens test it (Optiver's well-known test is 80 questions in 8 minutes).
// The answer is accepted the moment it is right, so speed is the whole game.
const MODES = [
  { id: '2m', label: '2-minute sprint', secs: 120 },
  { id: '8m', label: '8-minute test', secs: 480 },
] as const
type ModeId = (typeof MODES)[number]['id']
interface Q { text: string; answer: number }

function makeQ(r: () => number): Q {
  switch (randInt(r, 0, 5)) {
    case 0: { const a = randInt(r, 12, 999), b = randInt(r, 12, 999); return { text: `${a} + ${b}`, answer: a + b } }
    case 1: { const a = randInt(r, 100, 999), b = randInt(r, 12, a); return { text: `${a} − ${b}`, answer: a - b } }
    case 2: { const a = randInt(r, 12, 99), b = randInt(r, 3, 19); return { text: `${a} × ${b}`, answer: a * b } }
    case 3: { const b = randInt(r, 3, 19), q = randInt(r, 4, 60); return { text: `${b * q} ÷ ${b}`, answer: q } }
    case 4: { const p = [5, 10, 15, 20, 25, 40, 75][randInt(r, 0, 6)], a = randInt(r, 4, 80) * 20; return { text: `${p}% of ${a}`, answer: (p * a) / 100 } }
    default: { const a = [0.25, 0.5, 0.75, 1.5, 2.5][randInt(r, 0, 4)], b = randInt(r, 4, 64) * 4; return { text: `${a} × ${b}`, answer: a * b } }
  }
}

export function MathSprint() {
  const [mode, setMode] = useState<ModeId>('2m')
  const secs = MODES.find((m) => m.id === mode)!.secs
  const [phase, setPhase] = useState<'idle' | 'run' | 'done'>('idle')
  const [left, setLeft] = useState<number>(secs)
  const [q, setQ] = useState<Q | null>(null)
  const [val, setVal] = useState('')
  const [score, setScore] = useState(0)
  const [skips, setSkips] = useState(0)
  const [best, setBest] = useState<Record<string, number>>(() => load('math.best', {}))
  const r = useRef(rng(newSeed()))
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (phase !== 'run') return
    const id = setInterval(() => setLeft((s) => s - 1), 1000)
    return () => clearInterval(id)
  }, [phase])
  useEffect(() => {
    if (phase !== 'run' || left > 0) return
    setPhase('done')
    if (score > (best[mode] ?? 0)) { const b = { ...best, [mode]: score }; setBest(b); save('math.best', b) }
  }, [left, phase, score, best, mode])

  const start = () => {
    r.current = rng(newSeed())
    setScore(0); setSkips(0); setLeft(secs); setVal(''); setQ(makeQ(r.current)); setPhase('run')
    setTimeout(() => input.current?.focus(), 0)
  }
  const next = () => { setVal(''); setQ(makeQ(r.current)); input.current?.focus() }
  const onType = (v: string) => {
    setVal(v)
    const n = parseAnswer(v)
    if (q && n != null && Math.abs(n - q.answer) < 1e-9) { setScore((s) => s + 1); next() }
  }
  const pace = phase === 'done' ? (score / secs) * 60 : null

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card p-4">
        <div className="flex flex-wrap items-center gap-2">
          {MODES.map((m) => (
            <button key={m.id} disabled={phase === 'run'} onClick={() => { setMode(m.id); setLeft(m.secs); setPhase('idle') }}
              className={`rounded-md border px-3 py-1.5 text-sm font-semibold disabled:opacity-50 ${mode === m.id ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-sunk'}`}>
              {m.label}
            </button>
          ))}
          <span className="num ml-auto text-sm font-semibold" aria-live="off">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-sunk">
          <div className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear" style={{ width: `${(left / secs) * 100}%` }} />
        </div>

        {phase === 'run' && q ? (
          <div className="py-10 text-center">
            <motion.p key={q.text} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15, ease: EASE }}
              className="num text-4xl font-bold tracking-tight">{q.text}</motion.p>
            <label className="mx-auto mt-6 block w-48">
              <span className="sr-only">Your answer</span>
              <input ref={input} inputMode="decimal" autoComplete="off" value={val} onChange={(e) => onType(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && val.trim()) { setSkips((s) => s + 1); next() } }}
                className="num w-full rounded-md border border-line bg-panel px-3 py-2 text-center text-xl outline-none focus:border-accent" />
            </label>
            <p className="mt-3 text-xs text-muted">Right answers move on by themselves. Press Enter to skip.</p>
          </div>
        ) : (
          <div className="py-10 text-center">
            {phase === 'done' ? (
              <>
                <p className="text-xs text-muted">Time is up</p>
                <p className="num mt-1 text-4xl font-bold tracking-tight">{score} correct</p>
                <p className="num mt-1 text-sm text-muted">{pace!.toFixed(1)} per minute · {skips} skipped</p>
              </>
            ) : (
              <p className="mx-auto max-w-sm text-sm text-muted">Add, subtract, multiply, divide, percentages and decimals. Type the answer; no calculator, no paper.</p>
            )}
            <button onClick={start} className="mt-6 rounded-md bg-accent px-5 py-2 text-sm font-bold text-white">{phase === 'done' ? 'Go again' : 'Start'}</button>
          </div>
        )}
      </section>

      <aside className="space-y-4">
        <div className="card p-4">
          <h2 className="text-sm font-semibold">Your best</h2>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {MODES.map((m) => <div key={m.id}><dt className="text-xs text-muted">{m.label}</dt><dd className="num text-xl font-bold">{best[m.id] ?? '—'}</dd></div>)}
          </dl>
        </div>
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">Why firms test this</h2>
          <p className="mt-2 text-muted">A trader prices things in their head all day: fair value, edge, position size. Fast, accurate arithmetic frees attention for the actual decision. 80 questions in 8 minutes works out to 10 a minute, a useful pace to aim for.</p>
        </div>
      </aside>
    </div>
  )
}
