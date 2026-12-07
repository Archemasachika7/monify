// Small SVG candle chart for the Gym's made-up markets. Flat fills, theme colours, optional marks.
import type { Candle } from '../../lib/gymLab'

export type CandleMark = { index: number; price: number; text: string; above: boolean; strong?: boolean }
export type CandleBox = { from: number; to: number; top: number; bottom: number; filled: boolean }

export function Candles({ bars, marks = [], boxes = [], highlight, height = 260, ariaLabel }: {
  bars: Candle[]; marks?: CandleMark[]; boxes?: CandleBox[]; highlight?: number; height?: number; ariaLabel: string
}) {
  const W = 640
  const lo = Math.min(...bars.map((b) => b.low))
  const hi = Math.max(...bars.map((b) => b.high))
  const pad = (hi - lo) * 0.08 || 1
  const step = W / bars.length
  const x = (i: number) => step * (i + 0.5)
  const y = (v: number) => 14 + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (height - 28)
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full" role="img" aria-label={ariaLabel}>
      {boxes.map((b, k) => (
        <rect key={k} x={x(b.from) - step / 2} width={x(b.to) - x(b.from) + step} y={y(b.top)} height={Math.max(1, y(b.bottom) - y(b.top))}
          className={b.filled ? 'fill-sunk' : 'fill-warn-soft'} />
      ))}
      {highlight !== undefined && <rect x={x(highlight) - step / 2} width={step} y={0} height={height} className="fill-accent-soft" />}
      {bars.map((b, i) => {
        const up = b.close >= b.open
        const top = y(Math.max(b.open, b.close))
        return (
          <g key={i} className={up ? 'fill-up stroke-up' : 'fill-down stroke-down'}>
            <line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} strokeWidth={1} />
            <rect x={x(i) - step * 0.32} width={step * 0.64} y={top} height={Math.max(1, y(Math.min(b.open, b.close)) - top)} />
          </g>
        )
      })}
      {marks.map((m, k) => (
        <text key={k} x={x(m.index)} y={m.above ? y(m.price) - 6 : y(m.price) + 14} textAnchor="middle"
          className={`text-[11px] ${m.strong ? 'fill-ink font-bold' : 'fill-muted'}`}>{m.text}</text>
      ))}
    </svg>
  )
}
