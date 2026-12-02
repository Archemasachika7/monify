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

// Flat coloured tile with the ticker's first letters. It stays visible when there is no company logo.
// Colours come from rupee notes and avoid green/red, which mean P&L.
const TILE = [
  ['#e4dbf7', '#4b2f86'], ['#d3eaf6', '#0c5073'], ['#f5e8a2', '#594805'], ['#dddfd0', '#3b4238'],
  ['#e9d9cb', '#5e3420'], ['#e8ecaa', '#454b0b'], ['#f3d6e6', '#7d1349'], ['#f6dfca', '#743b0f'],
]
const TILE_DARK = [
  ['#2c2347', '#cdb9f7'], ['#123648', '#8fd6f6'], ['#383008', '#f3dd6d'], ['#2c352b', '#dde2d0'],
  ['#3a281d', '#e8c4a8'], ['#303409', '#e2e86a'], ['#401b30', '#f5b0d3'], ['#3f2913', '#f6bf8f'],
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
  const [loaded, setLoaded] = useState('')
  return (
    <span aria-hidden className="symbol-avatar relative grid shrink-0 place-items-center overflow-hidden font-bold tracking-tight"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.2), background: bg, color: fg, fontSize: Math.round(size * 0.32) }}>
      {clean.slice(0, 2)}
      {/* The server fetches the logo, so the browser never contacts the logo sites. Indices have no logo.
          Browsers keep logos for 7 days. Raise v when a logo is hidden or replaced. */}
      {symbol && !symbol.startsWith('^') && <img key={symbol} src={`/api/logo/${encodeURIComponent(symbol)}?v=2`} alt="" width={size} height={size}
        loading="lazy" decoding="async" draggable={false} data-loaded={loaded === symbol} onLoad={() => setLoaded(symbol)} />}
    </span>
  )
}
