// Hero illustration: a candlestick chart that DRAWS itself (wicks stroke in, bodies grow from
// the open), then VWAP traces through, then the opening-range band and a marker land.
// Primary = candles, secondary = VWAP + levels, ambient = last candle breathing.
import { motion } from 'motion/react'
import { EASE } from '../lib/motion'

// Deterministic series (no Math.random: same drawing every load).
const raw = [
  [62, 70, 58, 68], [68, 74, 64, 66], [66, 69, 55, 57], [57, 63, 52, 61], [61, 72, 60, 71],
  [71, 78, 69, 76], [76, 77, 66, 68], [68, 71, 62, 70], [70, 84, 69, 82], [82, 88, 79, 86],
  [86, 87, 76, 78], [78, 85, 77, 84], [84, 95, 83, 93], [93, 96, 86, 88], [88, 99, 87, 97],
]
const W = 520, H = 300, PAD = 24
const lo = 48, hi = 102
const y = (v: number) => PAD + ((hi - v) / (hi - lo)) * (H - PAD * 2)
const step = (W - PAD * 2) / raw.length
const x = (i: number) => PAD + step * i + step / 2

const vwap = raw.map((_, i) => {
  const s = raw.slice(0, i + 1)
  return s.reduce((a, k) => a + (k[1] + k[2] + k[3]) / 3, 0) / s.length
})
const vwapPath = vwap.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')

export function CandleDoodle() {
  const per = 0.045 // micro-cascade per candle, 15 candles ~ 0.68s
  const drawEnd = raw.length * per + 0.35
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Animated candlestick chart being marked up">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={PAD} x2={W - PAD} y1={PAD + f * (H - PAD * 2)} y2={PAD + f * (H - PAD * 2)}
          stroke="var(--line)" strokeDasharray="2 6" />
      ))}

      {/* M2 opening-range band */}
      <motion.rect
        x={PAD} width={W - PAD * 2} y={y(74)} height={y(52) - y(74)} fill="var(--sunk)"
        initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} style={{ originX: 0 }}
        transition={{ delay: 0.1, duration: 0.5, ease: EASE }}
      />

      {raw.map(([o, h, l, c], i) => {
        const up = c >= o
        const col = up ? 'var(--up)' : 'var(--down)'
        const top = y(Math.max(o, c)), bot = y(Math.min(o, c))
        const last = i === raw.length - 1
        return (
          <g key={i}>
            <motion.line
              x1={x(i)} x2={x(i)} y1={y(h)} y2={y(l)} stroke={col} strokeWidth={1.5} strokeLinecap="round"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
              transition={{ delay: 0.2 + i * per, duration: 0.25, ease: EASE }}
            />
            <motion.rect
              x={x(i) - step * 0.3} width={step * 0.6} y={top} height={Math.max(bot - top, 2)} rx={2} fill={col}
              style={{ originY: up ? 1 : 0 }}
              initial={{ scaleY: 0 }}
              animate={last ? { scaleY: [0, 1, 0.94, 1] } : { scaleY: 1 }}
              transition={last
                ? { delay: 0.3 + i * per, duration: 3.2, times: [0, 0.12, 0.6, 1], ease: 'easeInOut', repeat: Infinity, repeatDelay: 0.4 }
                : { delay: 0.3 + i * per, duration: 0.28, ease: EASE }}
            />
          </g>
        )
      })}

      {/* M1 VWAP traces through after the candles */}
      <motion.path
        d={vwapPath} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
        transition={{ delay: drawEnd, duration: 0.6, ease: EASE }}
      />
      <motion.text
        x={W - PAD} y={y(vwap[vwap.length - 1]) + 16} textAnchor="end" className="num" fontSize="11" fill="var(--accent)"
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
        transition={{ delay: drawEnd + 0.5, duration: 0.28, ease: EASE }}
      >
        M1 VWAP
      </motion.text>

      {/* M2 breakout marker lands with a small overshoot */}
      <motion.g
        initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }}
        style={{ originX: `${x(8)}px`, originY: `${y(88)}px` }}
        transition={{ delay: drawEnd + 0.7, type: 'spring', bounce: 0.3, duration: 0.4 }}
      >
        <path d={`M${x(8) - 6},${y(88) - 12} L${x(8) + 6},${y(88) - 12} L${x(8)},${y(88) - 4} Z`} fill="var(--ink)" />
        <text x={x(8)} y={y(88) - 18} textAnchor="middle" className="num" fontSize="11" fill="var(--ink)">M2 break</text>
      </motion.g>
    </svg>
  )
}
