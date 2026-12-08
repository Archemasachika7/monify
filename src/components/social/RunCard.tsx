// The share card and replay clip for a feed post. Both are drawn by the app from the post's numbers, which the
// server worked out; there is no upload and no stored video. The limits line is part of the drawing, so a
// caption cannot remove it. The replay draws the curve, drops a dot for each trade and counts the numbers up.
// It plays only while on screen, and shows the still card when the person prefers less motion.
import { useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, RotateCcw } from 'lucide-react'
import type { RunStats } from '../../lib/api'

const W = 600, H = 340
const PLOT = { x: 24, y: 128, w: 552, h: 150 }
const REPLAY_MS = 4200
export const LIMITS = 'Past results do not predict future results. Practice money only. Not advice.'

const date = (t: number) => new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })
const pct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`
const ticker = (s: string | null) => (s ?? '').replace(/\.(NS|BO)$/, '')
const ease = (p: number) => 1 - (1 - p) ** 3

function geometry(stats: RunStats) {
  const pts = stats.curve
  const t0 = pts[0]?.[0] ?? stats.from, t1 = pts[pts.length - 1]?.[0] ?? stats.to
  const vals = pts.map(([, v]) => v)
  const lo = Math.min(100, ...vals), hi = Math.max(100, ...vals)
  const pad = (hi - lo) * 0.08 || 1
  const x = (t: number) => PLOT.x + ((t - t0) / Math.max(1, t1 - t0)) * PLOT.w
  const y = (v: number) => PLOT.y + PLOT.h - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * PLOT.h
  const path = pts.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join('')
  // Each trade mark sits on the curve at its time.
  const valueAt = (t: number) => {
    let best = pts[0]
    for (const p of pts) { if (p[0] <= t) best = p; else break }
    return best?.[1] ?? 100
  }
  const dots = stats.marks.map(([t, side]) => ({ x: x(t), y: y(valueAt(t)), side, at: (t - t0) / Math.max(1, t1 - t0) }))
  return { path, dots, base: y(100), points: pts.map(([t, v]) => ({ t, v, x: x(t), y: y(v) })) }
}

export function RunCard({ stats, replay = false, label }: { stats: RunStats; replay?: boolean; label?: string }) {
  const reduce = useReducedMotion()
  const svg = useRef<SVGSVGElement>(null)
  const geo = useMemo(() => geometry(stats), [stats])
  const animated = replay && !reduce
  const [p, setP] = useState(animated ? 0 : 1)
  const [run, setRun] = useState(0)
  const [hover, setHover] = useState<{ t: number; v: number; x: number; y: number } | null>(null)
  // Scrub along the curve with a pointer or finger to read the value on any day.
  const scrub = (e: React.PointerEvent<SVGSVGElement>) => {
    if (p < 1 || !geo.points.length) return
    const box = e.currentTarget.getBoundingClientRect()
    const vx = ((e.clientX - box.left) / box.width) * W
    if (vx < PLOT.x - 8 || vx > PLOT.x + PLOT.w + 8) { setHover(null); return }
    let best = geo.points[0]
    for (const pt of geo.points) if (Math.abs(pt.x - vx) < Math.abs(best.x - vx)) best = pt
    setHover(best)
  }
  const step = (dir: 1 | -1) => {
    if (!geo.points.length) return
    const i = hover ? geo.points.findIndex((pt) => pt.t === hover.t) : dir === 1 ? -1 : geo.points.length
    setHover(geo.points[Math.max(0, Math.min(geo.points.length - 1, i + dir))])
  }

  useEffect(() => {
    if (!animated || !svg.current) { setP(1); return }
    let frame = 0, start = 0, visible = false, elapsed = 0
    setP(0)
    const tick = (now: number) => {
      if (!visible) return
      if (!start) start = now - elapsed
      elapsed = now - start
      const next = Math.min(1, elapsed / REPLAY_MS)
      setP(next)
      if (next < 1) frame = requestAnimationFrame(tick)
    }
    // Stopped until it scrolls into view, and paused when it leaves.
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0.4
      cancelAnimationFrame(frame)
      if (visible) { start = 0; frame = requestAnimationFrame(tick) }
    }, { threshold: [0, 0.4, 1] })
    seen.observe(svg.current)
    return () => { seen.disconnect(); cancelAnimationFrame(frame) }
  }, [animated, run])

  const k = ease(p)
  const sub = stats.kind === 'backtest'
    ? `${ticker(stats.symbol)} · ${stats.barSize === '15m' ? '15-minute bars' : 'daily bars'} · ${date(stats.from)} to ${date(stats.to)}`
    : `Practice account · ${stats.currency} · ${date(stats.from)} to ${date(stats.to)}`
  const facts = [
    ['Buy & hold', stats.buyHold == null ? 'n/a' : pct(stats.buyHold * k)],
    ['Worst drop', `${(stats.maxDrawdown * k).toFixed(1)}%`],
    ['Win rate', stats.winRate == null ? 'n/a' : `${Math.round(stats.winRate * k)}%`],
    ['Trades', String(Math.round(stats.trades * k))],
  ]

  return (
    <figure className="run-card">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label ?? `${stats.title}: ${pct(stats.ret)} over ${sub}. ${stats.trades} trades. ${LIMITS}`}
        className="block h-auto w-full touch-pan-y rounded-md border border-line" style={{ background: 'var(--panel)' }}
        onPointerMove={scrub} onPointerDown={scrub} onPointerLeave={() => setHover(null)} tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) } else if (e.key === 'Escape') setHover(null) }}
        onBlur={() => setHover(null)}>
        <text x={24} y={38} fontSize={20} fontWeight={600} fill="var(--ink)">{stats.title.slice(0, 44)}</text>
        <text x={24} y={60} fontSize={13} fill="var(--muted)">{sub}</text>
        <text x={576} y={48} fontSize={34} fontWeight={600} textAnchor="end" fill={stats.ret >= 0 ? 'var(--up)' : 'var(--down)'} className="num">{pct(stats.ret * k)}</text>
        {facts.map(([name, value], i) => (
          <g key={name} transform={`translate(${24 + i * 138}, 92)`}>
            <text fontSize={11} fill="var(--muted)">{name}</text>
            <text y={18} fontSize={15} fontWeight={600} fill="var(--ink)" className="num">{value}</text>
          </g>
        ))}
        <line x1={PLOT.x} x2={PLOT.x + PLOT.w} y1={geo.base} y2={geo.base} stroke="var(--line)" strokeDasharray="3 4" />
        <path d={geo.path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" pathLength={1}
          strokeDasharray={1} strokeDashoffset={1 - p} />
        {geo.dots.map((d, i) => d.at <= p + 1e-6 && (
          <circle key={i} cx={d.x} cy={d.y} r={3.5} fill={d.side === 1 ? 'var(--panel)' : 'var(--accent)'} stroke="var(--accent)" strokeWidth={1.5} />
        ))}
        {hover && (() => {
          const change = hover.v - 100
          const label = `${date(hover.t)}  ${change >= 0 ? '+' : '−'}${Math.abs(change).toFixed(1)}%`
          const bw = 128, bx = Math.min(Math.max(hover.x - bw / 2, PLOT.x), PLOT.x + PLOT.w - bw)
          return (
            <g pointerEvents="none">
              <line x1={hover.x} x2={hover.x} y1={PLOT.y - 4} y2={PLOT.y + PLOT.h} stroke="var(--muted)" strokeWidth={1} />
              <circle cx={hover.x} cy={hover.y} r={5} fill="var(--panel)" stroke="var(--ink)" strokeWidth={2} />
              <rect x={bx} y={PLOT.y - 26} width={bw} height={20} rx={4} fill="var(--ink)" />
              <text x={bx + bw / 2} y={PLOT.y - 12} fontSize={11} fontWeight={600} textAnchor="middle" fill="var(--panel)" className="num">{label}</text>
            </g>
          )
        })()}
        <text x={24} y={308} fontSize={11} fill="var(--muted)">{stats.costsIncluded ? 'Estimated charges included. ' : ''}Numbers worked out by KellyOS from the chart{stats.kind === 'practice' ? ' and practice orders' : ''}.</text>
        <text x={24} y={326} fontSize={11} fontWeight={600} fill="var(--ink)">{LIMITS}</text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span><span aria-hidden>○</span> buy <span aria-hidden className="ml-2">●</span> sell</span>
        <span className="hidden sm:inline">Move along the curve to read any day</span>
        {animated && p >= 1 && <button type="button" onClick={() => setRun((n) => n + 1)} className="inline-flex min-h-9 items-center gap-1 hover:text-ink"><RotateCcw size={13} aria-hidden /> Replay</button>}
        <button type="button" onClick={() => svg.current && downloadPng(svg.current, stats.title)} className="inline-flex min-h-9 items-center gap-1 hover:text-ink"><Download size={13} aria-hidden /> Save picture</button>
      </figcaption>
    </figure>
  )
}

/** Saves the card as a PNG, with the theme colours written in so it looks the same outside the app. */
async function downloadPng(node: SVGSVGElement, title: string) {
  const css = getComputedStyle(document.documentElement)
  const markup = new XMLSerializer().serializeToString(node).replace(/var\((--[a-z-]+)\)/g, (_, name: string) => css.getPropertyValue(name).trim() || '#000')
  const withBg = markup.replace(/^<svg([^>]*?)\sxmlns="[^"]*"/, '<svg$1').replace('<svg',`<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}"`).replace(/style="[^"]*"/, `style="background:${css.getPropertyValue('--panel').trim()}"`)
  const url = URL.createObjectURL(new Blob([withBg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = url })
    const canvas = document.createElement('canvas')
    canvas.width = W * 2; canvas.height = H * 2
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = css.getPropertyValue('--panel').trim() || '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = `${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'kellyos-run'}.png`
    a.click()
  } finally { URL.revokeObjectURL(url) }
}
