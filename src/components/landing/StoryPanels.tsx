import { motion, useTransform, type MotionValue } from 'motion/react'
import type { ReactNode } from 'react'

// Every price and result here is made up. Figures are worked out from the same numbers as the drawings.
const W = 480
const H = 236
const PAD = { left: 12, right: 12, top: 18, bottom: 28 }
const scale = (from: number, to: number, start: number, end: number) => (v: number) => start + ((v - from) / (to - from)) * (end - start)
const path = (points: [number, number][]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')
const percent = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)}%`

type PanelProps = { draw: MotionValue<number> }

function Panel({ title, stats, label, children }: { title: string; stats: [string, string][]; label: string; children: ReactNode }) {
  return (
    <figure className="story-panel">
      <figcaption><strong>{title}</strong><span>Made-up numbers</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>{children}</svg>
      <dl>{stats.map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="num">{value}</dd></div>)}</dl>
    </figure>
  )
}

/** Yearly volatility in percent, over different numbers of days. */
const CONE = [
  { days: 10, min: 12, low: 21, high: 35, max: 48, now: 31 },
  { days: 20, min: 14, low: 22, high: 33, max: 43, now: 38 },
  { days: 40, min: 16, low: 23, high: 32, max: 38, now: 34 },
  { days: 60, min: 18, low: 23, high: 31, max: 35, now: 31 },
  { days: 90, min: 19, low: 24, high: 30, max: 33, now: 29 },
  { days: 120, min: 20, low: 24, high: 29, max: 31, now: 28 },
]

export function DeskPanel({ draw }: PanelProps) {
  const x = scale(0, CONE.length - 1, PAD.left + 10, W - PAD.right - 12)
  const y = scale(8, 50, H - PAD.bottom, PAD.top)
  const band = (low: 'min' | 'low', high: 'max' | 'high') => `${path([
    ...CONE.map((c, i): [number, number] => [x(i), y(c[high])]),
    ...CONE.map((c, i): [number, number] => [x(i), y(c[low])]).reverse(),
  ])}Z`
  const now = path(CONE.map((c, i) => [x(i), y(c.now)]))
  const bands = useTransform(draw, (v) => Math.min(1, v * 2))
  const twenty = CONE[1]
  return (
    <Panel title="VOL NOVA" label={`Volatility for a made-up stock. At 20 days it is ${twenty.now}%, above its usual range of ${twenty.low} to ${twenty.high}%.`}
      stats={[['20 days, now', `${twenty.now}%`], ['Usual range', `${twenty.low}–${twenty.high}%`], ['Highest', `${twenty.max}%`]]}>
      <motion.g style={{ opacity: bands }}>
        <path d={band('min', 'max')} fill="var(--market-rule)" opacity=".55" />
        <path d={band('low', 'high')} fill="var(--market-rule)" />
      </motion.g>
      <motion.path d={now} className="story-line" stroke="var(--market-ink)" style={{ pathLength: draw }} />
      {CONE.map((c, i) => <text key={c.days} x={x(i)} y={H - 8} textAnchor="middle">{c.days}d</text>)}
    </Panel>
  )
}

const IDEA = [
  100, 100.8, 102.2, 103.4, 102.9, 104.1, 105.6, 106.9, 106.1, 107.8, 105.0, 101.2, 97.6,
  94.3, 92.8, 94.1, 96.7, 98.2, 99.9, 101.4, 102.8, 102.1, 103.0, 103.6, 102.9, 104.3,
]
const HOLD = [
  100, 101.2, 102.6, 102.1, 103.9, 105.2, 104.6, 106.4, 108.1, 109.0, 107.2, 104.8, 102.1,
  100.4, 98.9, 99.6, 101.5, 103.1, 102.6, 104.9, 106.8, 108.2, 107.5, 108.4, 109.1, 109.6,
]
const gain = (values: number[]) => values[values.length - 1] / values[0] - 1
function worstFall(values: number[]) {
  let peak = values[0]
  return values.reduce((worst, value) => {
    peak = Math.max(peak, value)
    return Math.min(worst, value / peak - 1)
  }, 0)
}

export function BacktestPanel({ draw }: PanelProps) {
  const x = scale(0, IDEA.length - 1, PAD.left, W - 122)
  const y = scale(91, 111, H - PAD.bottom, PAD.top)
  const line = (values: number[]) => path(values.map((value, i) => [x(i), y(value)]))
  const labels = useTransform(draw, (v) => Math.max(0, (v - 0.8) / 0.2))
  const stats: [string, string][] = [['Your idea', percent(gain(IDEA))], ['Buy and hold', percent(gain(HOLD))], ['Idea’s worst fall', percent(worstFall(IDEA))]]
  return (
    <Panel title="Backtest result" stats={stats} label={`A made-up backtest. ${stats.map((s) => s.join(' ')).join(', ')}.`}>
      <line x1={PAD.left} x2={W - 122} y1={y(100)} y2={y(100)} stroke="var(--market-rule)" />
      <motion.path d={line(HOLD)} className="story-line" stroke="var(--market-mist)" style={{ pathLength: draw }} />
      <motion.path d={line(IDEA)} className="story-line" stroke="var(--market-blue)" style={{ pathLength: draw }} />
      <motion.g style={{ opacity: labels }}>
        <text x={W - 114} y={y(HOLD[HOLD.length - 1]) + 4}>Buy and hold</text>
        <text x={W - 114} y={y(IDEA[IDEA.length - 1]) + 4} className="story-label-idea">Your idea</text>
      </motion.g>
      <text x={PAD.left} y={H - 8}>Start</text>
      <text x={W - 122} y={H - 8} textAnchor="end">End</text>
    </Panel>
  )
}

// A coin lands your way 60% of the time. A win pays the same amount you bet.
const WIN = 0.6
const BEST = 2 * WIN - 1
const TOO_BIG = 0.5
const growth = (bet: number) => WIN * Math.log(1 + bet) + (1 - WIN) * Math.log(1 - bet)
const perBet = (bet: number) => Math.exp(growth(bet)) - 1
const BETS = Array.from({ length: 56 }, (_, i) => i / 100)

export function GymPanel({ draw }: PanelProps) {
  const x = scale(0, 0.55, PAD.left + 6, W - PAD.right - 6)
  const y = scale(growth(0.55), growth(BEST) + 0.006, H - PAD.bottom, PAD.top)
  // The dot starts with a bet that is too big, then moves to the best size.
  const bet = useTransform(draw, (v) => TOO_BIG - (TOO_BIG - BEST) * v)
  const cx = useTransform(bet, (v) => x(v))
  const cy = useTransform(bet, (v) => y(growth(v)))
  return (
    <Panel title="A coin that wins 60% of the time" label={`Long-run growth for different bet sizes. A win pays the same amount you bet. Growth is highest when you bet ${Math.round(BEST * 100)}% of your money. Betting ${TOO_BIG * 100}% loses money over time.`}
      stats={[['Best bet', `${Math.round(BEST * 100)}%`], ['Growth per bet', percent(perBet(BEST))], [`If you bet ${TOO_BIG * 100}%`, percent(perBet(TOO_BIG))]]}>
      <line x1={x(0)} x2={x(0.55)} y1={y(0)} y2={y(0)} stroke="var(--market-rule)" />
      <path d={path(BETS.map((b) => [x(b), y(growth(b))]))} className="story-line" stroke="var(--market-blue)" />
      <motion.circle cx={cx} cy={cy} r="8" fill="var(--signal)" stroke="var(--market-night)" strokeWidth="3" />
      <text x={x(0)} y={H - 8}>Bet 0%</text>
      <text x={x(BEST)} y={H - 8} textAnchor="middle">{Math.round(BEST * 100)}%</text>
      <text x={x(TOO_BIG)} y={H - 8} textAnchor="middle">{TOO_BIG * 100}%</text>
    </Panel>
  )
}
