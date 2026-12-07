import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CircleCheck, Pause, Play, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { EASE, EASE_EXIT } from '../lib/motion'

// A looping in-page "product video": search → stock page → buy → filled → P&L.
// Pure HTML + motion, so it's crisp at any size and weighs nothing. Pausable; static for reduced motion.
const SCENES = ['search', 'stock', 'order', 'filled', 'pnl'] as const
const LEN = [2600, 2800, 2600, 2000, 3200]
const PATH = 'M0 70 L20 64 L40 68 L60 52 L80 56 L100 40 L120 46 L140 30 L160 34 L180 22 L200 26 L220 14'

export function ProductFilm() {
  const reduce = useReducedMotion()
  const [i, setI] = useState(reduce ? 4 : 0)
  const [playing, setPlaying] = useState(!reduce)

  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setI((x) => (x + 1) % SCENES.length), LEN[i])
    return () => clearTimeout(t)
  }, [i, playing])

  const scene = SCENES[i]
  return (
    <figure className="relative overflow-hidden rounded-xl border border-line bg-panel" aria-label="KellyOS product demo">
      <div className="flex items-center gap-1.5 border-b border-line bg-sunk px-3 py-2">
        <span className="size-2.5 rounded-full bg-line" /><span className="size-2.5 rounded-full bg-line" /><span className="size-2.5 rounded-full bg-line" />
        <span className="ml-3 truncate text-[11px] text-muted">monify.antideploy.app/app</span>
        <button onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause demo' : 'Play demo'} className="ml-auto text-muted hover:text-ink">
          {playing ? <Pause size={13} /> : <Play size={13} />}
        </button>
      </div>

      <div className="relative h-[340px] p-5">
        <AnimatePresence mode="wait">
          <motion.div key={scene} className="absolute inset-5"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.2, ease: EASE_EXIT } }}>
            {scene === 'search' && <SceneSearch />}
            {(scene === 'stock' || scene === 'order' || scene === 'filled') && <SceneStock order={scene !== 'stock'} filled={scene === 'filled'} />}
            {scene === 'pnl' && <ScenePnl />}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="grid grid-cols-5 gap-1 px-5 pb-4">
        {SCENES.map((s, k) => (
          <button key={s} onClick={() => setI(k)} aria-label={`Go to step ${k + 1}`} className="h-1 overflow-hidden rounded-full bg-line">
            {k < i && <span className="block h-full w-full bg-accent" />}
            {k === i && <motion.span key={`${i}-${playing}`} className="block h-full bg-accent" initial={{ width: playing ? '0%' : '100%' }} animate={{ width: '100%' }} transition={{ duration: playing ? LEN[k] / 1000 : 0, ease: 'linear' }} />}
          </button>
        ))}
      </div>
    </figure>
  )
}

function Typed({ text, speed = 110 }: { text: string; speed?: number }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (n >= text.length) return
    const t = setTimeout(() => setN(n + 1), speed)
    return () => clearTimeout(t)
  }, [n, text, speed])
  return <>{text.slice(0, n)}<motion.span animate={{ opacity: [1, 0] }} transition={{ repeat: Infinity, duration: 0.6 }} className="ml-px inline-block h-4 w-px bg-ink align-middle" /></>
}

function SceneSearch() {
  return (
    <div>
      <p className="text-xs font-semibold text-muted">1 · Find a stock</p>
      <div className="mt-3 flex items-center gap-2 rounded-md border border-accent bg-panel px-3 py-2.5 text-sm">
        <Search size={15} className="text-muted" /><Typed text="reliance" />
      </div>
      <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }} className="mt-1 rounded-md border border-line">
        {[['RELIANCE', 'Reliance Industries Ltd', 'NSE'], ['RELIANCE', 'Reliance Industries Ltd', 'BSE'], ['RPOWER', 'Reliance Power Ltd', 'NSE']].map(([s, n, e], k) => (
          <li key={k} className={`flex items-center gap-3 px-3 py-2 text-sm ${k === 0 ? 'bg-sunk' : ''}`}>
            <span className="flex-1"><b>{s}</b><span className="block text-xs text-muted">{n}</span></span>
            <span className="rounded border border-line px-1.5 text-[10px] font-semibold text-muted">{e}</span>
          </li>
        ))}
      </motion.ul>
    </div>
  )
}

function SceneStock({ order, filled }: { order: boolean; filled: boolean }) {
  return (
    <div className="relative h-full">
      <p className="text-xs font-semibold text-muted">{order ? (filled ? '3 · Order filled at the live price' : '2 · Tap Buy, pick a quantity') : '2 · Check the chart'}</p>
      <div className="mt-2 flex items-baseline gap-2">
        <b className="text-lg">RELIANCE</b><span className="rounded border border-line px-1 text-[10px] font-semibold text-muted">NSE</span>
      </div>
      <p className="num text-2xl font-bold">₹1,396.20 <span className="text-sm font-semibold text-up">+22.30 (+1.62%)</span></p>
      <svg viewBox="0 0 220 80" className="mt-3 h-28 w-full" preserveAspectRatio="none" aria-hidden>
        <motion.path d={PATH} fill="none" stroke="var(--up)" strokeWidth="2" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: order ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: EASE }} />
      </svg>
      {!order && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }} className="mt-3 grid grid-cols-2 gap-2">
          <span className="rounded-md bg-accent py-2 text-center text-sm font-bold text-white">Buy</span>
          <span className="rounded-md bg-down py-2 text-center text-sm font-bold text-white opacity-40">Sell</span>
        </motion.div>
      )}
      {order && (
        <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.35, ease: EASE }}
          className="absolute inset-x-0 bottom-0 overflow-hidden rounded-lg border border-line bg-panel shadow-[0_-8px_30px_rgba(0,0,0,0.08)]">
          <div className="bg-accent px-4 py-2 text-sm font-bold text-white">Buy RELIANCE · ₹1,396.20</div>
          <div className="grid grid-cols-3 gap-2 p-3 text-xs">
            <span><span className="block text-muted">Qty</span><b className="num text-sm">10</b></span>
            <span><span className="block text-muted">Value</span><b className="num text-sm">₹13,962</b></span>
            <span><span className="block text-muted">Charges</span><b className="num text-sm">₹16.76</b></span>
          </div>
          <div className="px-3 pb-3">
            <motion.div animate={filled ? { scale: [1, 0.97, 1] } : {}} className="rounded-md bg-accent py-2 text-center text-sm font-bold text-white">Buy 10 RELIANCE</motion.div>
          </div>
        </motion.div>
      )}
      {filled && (
        <motion.div initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', bounce: 0.35, duration: 0.45, delay: 0.3 }}
          className="absolute right-0 top-0 flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-[0_6px_24px_rgba(0,0,0,0.08)]">
          <CircleCheck size={15} className="text-up" /> Bought 10 RELIANCE at ₹1,396.20
        </motion.div>
      )}
    </div>
  )
}

function ScenePnl() {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 1400); setV(1240 * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div>
      <p className="text-xs font-semibold text-muted">4 · Track your returns live</p>
      <div className="mt-3 rounded-lg border border-line p-4">
        <p className="text-xs text-muted">Account value</p>
        <p className="num text-2xl font-bold">₹10,01,223.24</p>
        <p className="num text-sm font-semibold text-up">+₹{v.toLocaleString('en-IN', { maximumFractionDigits: 0 })} today</p>
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {[['RELIANCE', '10 shares', '+₹1,240', '+8.9%'], ['TCS', '4 shares', '+₹312', '+2.1%'], ['AAPL', '3 shares', '−$4.10', '−0.5%']].map(([s, q, p, pc], k) => (
          <motion.li key={s} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + k * 0.12, ease: EASE }}
            className="flex items-center justify-between rounded-md border border-line px-3 py-2">
            <span><b>{s}</b> <span className="text-xs text-muted">{q}</span></span>
            <span className={`num text-right font-semibold ${p.startsWith('+') ? 'text-up' : 'text-down'}`}>{p} <span className="text-xs">{pc}</span></span>
          </motion.li>
        ))}
      </ul>
    </div>
  )
}
