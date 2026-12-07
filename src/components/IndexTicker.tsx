// A thin strip that scrolls index names, last values and day change, the way an exchange's
// ticker board does. It loops by drawing the row twice, pauses on hover or keyboard focus,
// and stays still for people who ask for less motion. Prices are delayed index quotes for
// learning with virtual money, never a signal to act on.
import { motion, useAnimationFrame, useMotionValue, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, type IndexItem } from '../lib/api'
import { usePoll } from '../lib/usePoll'

/** Pixels per second. Slow enough to read a name and its number before it leaves. */
const SPEED = 36
/** A quote older than this, while its market is meant to be open, is called delayed. */
const LATE_MS = 20 * 60 * 1000
const plain = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

type Flash = { dir: 1 | -1; n: number }

export function IndexTicker({ className = '' }: { className?: string }) {
  const { data, error } = usePoll(() => api.indices(), 60_000)
  const reduce = useReducedMotion() ?? false
  const [paused, setPaused] = useState({ hover: false, focus: false })
  /** How many copies of the row it takes to fill the strip and still loop without a gap. */
  const [copies, setCopies] = useState(1)
  const flashes = useFlashes(data?.indices)
  const box = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const width = useRef(0)

  // Like a board, the strip always runs: a short row is repeated until it fills the strip.
  useLayoutEffect(() => {
    const outer = box.current
    const inner = row.current
    if (!outer || !inner) return
    const measure = () => {
      width.current = inner.offsetWidth
      setCopies(inner.offsetWidth ? Math.ceil(outer.clientWidth / inner.offsetWidth) + 1 : 1)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(outer)
    watch.observe(inner)
    return () => watch.disconnect()
  }, [data])

  const moving = !reduce && !!data
  useEffect(() => { if (!moving) x.set(0) }, [moving, x])

  useAnimationFrame((_, delta) => {
    if (!moving || paused.hover || paused.focus || !width.current) return
    // Cap the step so a long pause in frames (a hidden tab) does not make the row jump far,
    // while a slow device still keeps roughly the same speed.
    let next = x.get() - (SPEED * Math.min(delta, 250)) / 1000
    if (next <= -width.current) next += width.current
    x.set(next)
  })

  const items = data?.indices ?? []
  const shown = items.filter((item) => item.quote)
  const allClosed = shown.length > 0 && shown.every((item) => !item.quote!.marketOpen)
  const status = !data
    ? (error ? 'Index quotes are unavailable. They will retry shortly.' : 'Loading index quotes…')
    : error ? 'Not updating, last prices shown'
      : allClosed ? 'Markets closed, last close shown'
        : 'Delayed quotes'

  return (
    <div
      className={`flex min-h-8 flex-none items-stretch overflow-hidden border-y border-line text-xs ${className}`}
      role="region" aria-label="Market ticker" tabIndex={0}
      onPointerEnter={() => setPaused((p) => ({ ...p, hover: true }))}
      onPointerLeave={() => setPaused((p) => ({ ...p, hover: false }))}
      onFocus={() => setPaused((p) => ({ ...p, focus: true }))}
      onBlur={() => setPaused((p) => ({ ...p, focus: false }))}
    >
      <p className="flex flex-none items-center gap-2 border-r border-line px-3 text-muted" aria-live="polite">
        <b className="font-semibold text-ink">Markets</b>
        {/* On a phone the status would fill the strip, so only a screen reader hears it there. */}
        <span className="sr-only sm:not-sr-only">{status}</span>
      </p>
      <div ref={box} className="relative min-w-0 flex-1 overflow-hidden">
        {data && (
          <motion.div className="flex h-full w-max items-center" style={{ x }}>
            <Row items={items} flashes={flashes} rowRef={row} />
            {moving && Array.from({ length: copies }, (_, n) => <Row key={n} items={items} flashes={flashes} hidden />)}
          </motion.div>
        )}
      </div>
    </div>
  )
}

function Row({ items, flashes, rowRef, hidden }: {
  items: IndexItem[]; flashes: Record<string, Flash>; rowRef?: React.Ref<HTMLDivElement>; hidden?: boolean
}) {
  return (
    <div ref={rowRef} className="flex flex-none items-center" aria-hidden={hidden || undefined}>
      {items.map(({ symbol, label, quote }) => (
        <span key={symbol} className="flex flex-none items-center gap-2 whitespace-nowrap px-4">
          <span className="font-medium text-muted">{label}</span>
          {quote ? (
            <>
              <Value text={plain.format(quote.price)} flash={flashes[symbol]} />
              <Move pct={quote.changePct} />
              {(!quote.marketOpen || Date.now() - quote.time * 1000 > LATE_MS) && (
                <span className="rounded-sm border border-line px-1 text-[10px] uppercase tracking-wide text-muted">
                  {quote.marketOpen ? 'Delayed' : 'Closed'}
                </span>
              )}
            </>
          ) : <span className="text-muted">Unavailable</span>}
        </span>
      ))}
    </div>
  )
}

/** The last value. When it changes, a soft green or red block fades out behind it. */
function Value({ text, flash }: { text: string; flash?: Flash }) {
  return (
    <span className="num relative px-0.5 font-medium tabular-nums text-ink">
      {flash && (
        <motion.span
          key={flash.n} aria-hidden className="absolute inset-0 rounded-sm"
          style={{ background: flash.dir > 0 ? 'var(--up-soft)' : 'var(--down-soft)' }}
          initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.2, ease: 'easeOut' }}
        />
      )}
      <span className="relative">{text}</span>
    </span>
  )
}

/** Day change. The sign and arrow carry the direction, so colour is never the only cue. */
function Move({ pct }: { pct: number }) {
  const text = Math.abs(pct).toFixed(2)
  if (text === '0.00') return <span className="num tabular-nums text-muted">0.00%</span>
  const up = pct > 0
  return (
    <span className={`num font-medium tabular-nums ${up ? 'text-up' : 'text-down'}`}>
      <span aria-hidden>{up ? '▲' : '▼'} </span>{up ? '+' : '−'}{text}%
    </span>
  )
}

/** Remembers each index's last price and counts a flash, up or down, whenever it changes. */
function useFlashes(items: IndexItem[] | undefined) {
  const last = useRef(new Map<string, number>())
  const [flashes, setFlashes] = useState<Record<string, Flash>>({})
  useEffect(() => {
    if (!items) return
    const next: Record<string, Flash> = {}
    for (const { symbol, quote } of items) {
      if (!quote) continue
      const before = last.current.get(symbol)
      if (before !== undefined && before !== quote.price) next[symbol] = { dir: quote.price > before ? 1 : -1, n: Date.now() }
      last.current.set(symbol, quote.price)
    }
    if (Object.keys(next).length) setFlashes((old) => ({ ...old, ...next }))
  }, [items])
  return flashes
}
