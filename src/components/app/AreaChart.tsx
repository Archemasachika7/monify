import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useId, useRef, useState } from 'react'
import { EASE } from '../../lib/motion'

// Responsive price area chart with a hover crosshair. Flat fill, no gradients.
// Coordinates are computed from the measured width so the stroke never stretches.
// Motion: the line draws itself left to right when a series first appears (or the range changes),
// and on hover a "flashlight" band lights the line around the cursor while the rest dims.

const SPOT = 56 // half-width of the lit band, px

export interface Point { time: number; close: number }

export function AreaChart({ points, up, height = 200, tone = 'light', accent, format, timeFormat, label }: {
  points: Point[] | null
  up: boolean
  height?: number
  tone?: 'light' | 'dark' | 'note'
  accent?: string
  format: (v: number) => string
  timeFormat: (t: number) => string
  label: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const reduce = useReducedMotion()
  const clip = `spot${useId().replace(/[^a-zA-Z0-9]/g, '')}` // useId has ':' / '«»', which break url(#…)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const dark = tone === 'dark'
  const note = tone === 'note'
  const color = accent ?? (up ? (dark ? '#3ddc97' : note ? 'var(--note-up)' : 'var(--up)') : (dark ? '#ff8a8a' : note ? 'var(--note-down)' : 'var(--down)'))
  const ring = dark ? 'var(--market-panel)' : note ? 'var(--note)' : 'var(--panel)'
  const grid = note ? 'var(--note-line)' : 'var(--line)'
  const guide = note ? 'var(--note-soft)' : 'var(--muted)'

  if (!points || points.length < 2 || !w) {
    return <div ref={wrap} style={{ height }} className={`w-full rounded-xl ${points ? '' : 'animate-pulse'} ${dark ? 'bg-white/5' : note ? 'bg-note-ink/7' : 'bg-sunk'}`} />
  }

  const vals = points.map((p) => p.close)
  const min = Math.min(...vals), max = Math.max(...vals)
  const span = max - min || 1
  const top = 14, bottom = 6
  const x = (i: number) => (i / (points.length - 1)) * w
  const y = (v: number) => top + (1 - (v - min) / span) * (height - top - bottom)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.close).toFixed(1)}`).join('')
  const base = y(points[0].close)
  const h = hover != null ? points[hover] : null

  const move = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect()
    const i = Math.round(((clientX - r.left) / r.width) * (points.length - 1))
    setHover(Math.max(0, Math.min(points.length - 1, i)))
  }

  return (
    <div ref={wrap} className="relative w-full touch-pan-y select-none" style={{ height }}
      onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)}
      role="img" aria-label={`${label} price chart, ${format(points[0].close)} to ${format(points[points.length - 1].close)}`}>
      <svg width={w} height={height} className="block overflow-visible" aria-hidden>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={w} y1={height * f} y2={height * f} stroke={dark ? 'rgba(203,214,237,0.10)' : grid} strokeDasharray="2 5" />)}
        <line x1={0} x2={w} y1={base} y2={base} stroke={dark ? 'rgba(203,214,237,0.45)' : guide} strokeOpacity={0.6} strokeDasharray="4 4" />
        {/* Same key = same series: polling updates do not redraw; a new range does. */}
        <motion.path key={`a${points[0].time}`} d={`${line}L${w},${height}L0,${height}Z`} fill={color}
          initial={reduce ? false : { opacity: 0 }} animate={{ opacity: (dark ? 0.13 : 0.08) * (h ? 0.6 : 1) }}
          transition={{ duration: 0.5, delay: reduce ? 0 : 0.45, ease: EASE }} />
        <motion.path key={`l${points[0].time}`} d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1, opacity: h ? 0.3 : 1 }}
          transition={{ pathLength: { duration: 0.9, ease: EASE }, opacity: { duration: 0.15 } }} />
        {h && (
          <>
            <defs>
              <clipPath id={clip}><rect x={x(hover!) - SPOT} y={0} width={SPOT * 2} height={height} /></clipPath>
            </defs>
            {/* flashlight: a flat lit band plus the full-strength line inside it */}
            <rect x={x(hover!) - SPOT} y={0} width={SPOT * 2} height={height} rx={6} fill={color} opacity={dark ? 0.08 : 0.06} />
            <path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${clip})`} />
          </>
        )}
        {h ? (
          <>
            <line x1={x(hover!)} x2={x(hover!)} y1={0} y2={height} stroke={dark ? 'rgba(255,255,255,0.35)' : guide} strokeWidth={1} />
            <circle cx={x(hover!)} cy={y(h.close)} r={5} fill={color} stroke={ring} strokeWidth={2} />
          </>
        ) : (
          <motion.circle cx={w} cy={y(vals[vals.length - 1])} r={4.5} fill={color} stroke={ring} strokeWidth={2}
            initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ delay: reduce ? 0 : 0.85, duration: 0.25, ease: EASE }}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
        )}
      </svg>
      {h && (
        <div className={`pointer-events-none absolute -top-2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg px-2.5 py-1 text-xs ${dark ? 'bg-white text-market-night' : 'border border-line bg-panel text-ink'}`}
          style={{ left: Math.max(70, Math.min(w - 70, x(hover!))) }}>
          <span className="num font-bold">{format(h.close)}</span>
          <span className={`ml-1.5 ${dark ? 'opacity-60' : 'text-muted'}`}>{timeFormat(h.time)}</span>
        </div>
      )}
    </div>
  )
}
