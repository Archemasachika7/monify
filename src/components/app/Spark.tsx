import { useEffect, useState } from 'react'
import { api } from '../../lib/api'

// Small price-line pieces shared by the dashboard, watchlist and holdings.
// Flat strokes and a flat translucent fill: no gradients, no glow.

const cache = new Map<string, Promise<number[]>>()

function loadCloses(symbol: string, range: '1D' | '1M'): Promise<number[]> {
  const key = `${symbol}:${range}`
  let p = cache.get(key)
  if (!p) {
    p = api.chart(symbol, range)
      .then(async (r) => {
        const closes = r.bars.map((b) => b.close).filter((v) => Number.isFinite(v))
        // Intraday can be empty before the open; fall back to the last week.
        if (closes.length < 2 && range === '1D') {
          const w = await api.chart(symbol, '1W')
          return w.bars.map((b) => b.close).filter((v) => Number.isFinite(v))
        }
        return closes
      })
      .catch(() => [])
    cache.set(key, p)
    setTimeout(() => cache.delete(key), 60_000)
  }
  return p
}

export function useCloses(symbol: string, range: '1D' | '1M' = '1D') {
  const [data, setData] = useState<number[] | null>(null)
  useEffect(() => {
    let alive = true
    loadCloses(symbol, range).then((d) => { if (alive) setData(d) })
    return () => { alive = false }
  }, [symbol, range])
  return data
}

export function Sparkline({ values, up, width = 96, height = 32, fill = true, className = '' }: {
  values: number[] | null; up?: boolean; width?: number; height?: number; fill?: boolean; className?: string
}) {
  if (!values || values.length < 2) {
    return <span aria-hidden className={`block rounded bg-sunk ${values ? '' : 'animate-pulse'} ${className}`} style={{ width, height }} />
  }
  const min = Math.min(...values), max = Math.max(...values)
  const span = max - min || 1
  const pad = 2
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * width,
    pad + (1 - (v - min) / span) * (height - pad * 2),
  ])
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  const rising = up ?? values[values.length - 1] >= values[0]
  const color = rising ? 'var(--up)' : 'var(--down)'
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className={`block overflow-visible ${className}`}>
      {fill && <path d={`${line}L${width},${height}L0,${height}Z`} fill={color} opacity={0.08} />}
      <path d={line} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

export function LiveSpark({ symbol, up, ...rest }: { symbol: string; up?: boolean; width?: number; height?: number; fill?: boolean; className?: string }) {
  const values = useCloses(symbol)
  return <Sparkline values={values} up={up} {...rest} />
}

// Flat coloured tile with the ticker's first letters, like a broker-app logo slot.
// Colours come from a fixed palette that avoids green/red, which mean P&L.
const TILE = [
  ['#e0e7ff', '#3730a3'], ['#e0f2fe', '#075985'], ['#fef3c7', '#92400e'], ['#fae8ff', '#86198f'],
  ['#f1f5f9', '#334155'], ['#ffedd5', '#9a3412'], ['#cffafe', '#155e75'], ['#fce7f3', '#9d174d'],
]
const TILE_DARK = [
  ['#1e2547', '#a5b4fc'], ['#0c2a3d', '#7dd3fc'], ['#33270c', '#fcd34d'], ['#2e1736', '#f0abfc'],
  ['#1f2630', '#cbd5e1'], ['#35200f', '#fdba74'], ['#0b2a33', '#67e8f9'], ['#341424', '#f9a8d4'],
]

// Re-render on theme flips (AppShell fires 'themechange').
export function useIsDark() {
  const read = () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
  const [dark, setDark] = useState(read)
  useEffect(() => {
    const on = () => setDark(read())
    window.addEventListener('themechange', on)
    return () => window.removeEventListener('themechange', on)
  }, [])
  return dark
}

export function tileColor(index: number, dark: boolean) {
  return (dark ? TILE_DARK : TILE)[index % TILE.length]
}

export function symbolHash(symbol: string) {
  let h = 0
  for (const c of symbol.replace(/^\^/, '').replace(/\.(NS|BO)$/, '')) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

export function SymbolAvatar({ symbol, size = 36 }: { symbol: string; size?: number }) {
  const clean = symbol.replace(/^\^/, '').replace(/\.(NS|BO)$/, '')
  const dark = useIsDark()
  const [bg, fg] = tileColor(symbolHash(symbol), dark)
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-lg font-bold tracking-tight"
      style={{ width: size, height: size, background: bg, color: fg, fontSize: Math.round(size * 0.32) }}>
      {clean.slice(0, 2)}
    </span>
  )
}
