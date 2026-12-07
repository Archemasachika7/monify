// A 20-second silent film for the landing page.
// The amber dot is the viewer. It is the only amber thing on screen, so the eye always knows where to look.
// Green and red are used only for gains and losses. Every background is a flat colour.
import { loadFont as loadDisplay } from '@remotion/google-fonts/Fraunces'
import { loadFont as loadText } from '@remotion/google-fonts/Inter'
import type { ReactNode } from 'react'
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { CANDLES, CLOSES, CONE, HOLD, IDEA, summary } from './data'

const { fontFamily: DISPLAY } = loadDisplay('normal', { weights: ['600'], subsets: ['latin'] })
const { fontFamily: TEXT } = loadText('normal', { weights: ['500', '600', '700'], subsets: ['latin', 'latin-ext'] })

const NIGHT = '#0b1530'
const PANEL = '#14244a'
const RULE = '#223666'
const MIST = '#cbd6ed'
const PAPER = '#f3f6ff'
const BLUE = '#8eabff'
const AMBER = '#ffc857'
const UP = '#35c493'
const DOWN = '#ff8085'

/** First and last frame of each scene. */
const S = { practise: [0, 108], order: [108, 252], test: [252, 396], risk: [396, 510], end: [510, 600] } as const
export const FRAMES = 600
type Scene = keyof typeof S

const SNAP = Easing.bezier(0.7, 0, 0.2, 1)
/** Goes from 0 to 1 between two frames. Sharp, with no bounce. */
const move = (frame: number, from: number, to: number, easing = SNAP) =>
  interpolate(frame, [from, to], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing })
const mix = (a: number, b: number, t: number) => a + (b - a) * t

interface Box { x: number; y: number; w: number; h: number }
interface Point { x: number; y: number }

function useLayout() {
  const { width, height } = useVideoConfig()
  const tall = height > width
  const panel: Box = tall ? { x: 64, y: 478, w: 952, h: 800 } : { x: 984, y: 120, w: 840, h: 840 }
  return {
    width, height, tall, panel,
    copy: tall ? { x: 64, y: 84 } : { x: 96, y: 336 },
    headline: tall ? 136 : 146, note: tall ? 48 : 50, label: tall ? 36 : 34,
    /** Where the charts are drawn, below the panel's title. */
    chart: { x: panel.x + 52, y: panel.y + 150, w: panel.w - 104, h: panel.h - 210 } as Box,
  }
}
type Layout = ReturnType<typeof useLayout>

// ── chart positions, shared by the charts and the dot ──

const PRICE = { low: 92, high: 115 }
function candleAt(box: Box, i: number, price: number): Point {
  return { x: box.x + (box.w * (i + 0.5)) / CANDLES.length, y: box.y + box.h * (1 - (price - PRICE.low) / (PRICE.high - PRICE.low)) }
}
const EQUITY = { low: 90, high: 112 }
function testBox(box: Box): Box { return { ...box, h: box.h - 190 } }
function testAt(box: Box, i: number, value: number): Point {
  const b = testBox(box)
  return { x: b.x + (b.w * i) / (IDEA.length - 1), y: b.y + b.h * (1 - (value - EQUITY.low) / (EQUITY.high - EQUITY.low)) }
}
function coneAt(box: Box, i: number, value: number): Point {
  const b = { x: box.x + 88, y: box.y + 112, w: box.w - 112, h: box.h - 172 }
  return { x: b.x + (b.w * i) / (CONE.length - 1), y: b.y + b.h * (1 - (value - 8) / 44) }
}
const buttonBox = (box: Box): Box => ({ x: box.x, y: box.y + box.h - 118, w: box.w, h: 118 })

const line = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')

/** A point part of the way along a list of points. */
function along(points: Point[], progress: number): Point {
  const at = Math.max(0, Math.min(points.length - 1, progress * (points.length - 1)))
  const i = Math.min(points.length - 2, Math.floor(at))
  return { x: mix(points[i].x, points[i + 1].x, at - i), y: mix(points[i].y, points[i + 1].y, at - i) }
}

// ── when things happen ──

const CLICK = S.order[0] + 74
const DRAW_CANDLES = [14, 84] as const
const DRAW_TEST = [S.test[0] + 18, S.test[0] + 92] as const
const TYPE = [S.risk[0] + 14, S.risk[0] + 40] as const
const even = Easing.linear

// ── text ──

/** A line that rises from below and leaves upwards. It is never only faded. */
function Rise({ children, from, to, delay = 0 }: { children: ReactNode; from: number; to: number; delay?: number }) {
  const frame = useCurrentFrame()
  const shift = mix(110, 0, move(frame, from + delay, from + delay + 16)) - 110 * move(frame, to - 12, to)
  return (
    <div style={{ overflow: 'hidden', paddingBottom: '0.14em', marginBottom: '-0.14em' }}>
      <div style={{ translate: `0 ${shift}%` }}>{children}</div>
    </div>
  )
}

function Copy({ scene, lines, note, layout }: { scene: Scene; lines: [string, string]; note: string; layout: Layout }) {
  const frame = useCurrentFrame()
  const [from, to] = S[scene]
  if (frame < from || frame >= to) return null
  return (
    <div style={{ position: 'absolute', left: layout.copy.x, top: layout.copy.y, color: PAPER }}>
      <div style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: layout.headline, lineHeight: 1.04, letterSpacing: '-0.035em', whiteSpace: 'nowrap' }}>
        <Rise from={from} to={to}>{lines[0]}</Rise>
        <Rise from={from} to={to} delay={4}>{lines[1]}</Rise>
      </div>
      <div style={{ marginTop: layout.tall ? 18 : 40, fontFamily: TEXT, fontWeight: 500, fontSize: layout.note, color: MIST, whiteSpace: 'nowrap' }}>
        <Rise from={from} to={to} delay={10}>{note}</Rise>
      </div>
    </div>
  )
}

// ── panel ──

/** Draws a scene inside the panel. It wipes in from the left and out to the right. */
function Stage({ scene, title, layout, children }: { scene: Scene; title: string; layout: Layout; children: ReactNode }) {
  const frame = useCurrentFrame()
  const [from, to] = S[scene]
  if (frame < from || frame >= to) return null
  const { panel, width, height, label } = layout
  const shown = move(frame, from, from + 14)
  const gone = move(frame, to - 10, to)
  return (
    <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }} fontFamily={TEXT}>
      <clipPath id={`clip-${scene}`}>
        <rect x={panel.x + panel.w * gone} y={panel.y} width={Math.max(0, panel.w * (shown - gone))} height={panel.h} />
      </clipPath>
      <g clipPath={`url(#clip-${scene})`}>
        <text x={panel.x + 52} y={panel.y + 82} fontSize={label + 4} fontWeight={700} fill={PAPER}>{title}</text>
        <text x={panel.x + panel.w - 52} y={panel.y + 82} fontSize={label - 4} fontWeight={500} fill={MIST} textAnchor="end">Made-up data</text>
        {children}
      </g>
    </svg>
  )
}

function PractiseChart({ layout }: { layout: Layout }) {
  const frame = useCurrentFrame()
  const { chart } = layout
  const drawn = move(frame, ...DRAW_CANDLES, even) * CANDLES.length
  const body = (chart.w / CANDLES.length) * 0.58
  return (
    <>
      {[95, 100, 105, 110].map((price) => {
        const { y } = candleAt(chart, 0, price)
        return <line key={price} x1={chart.x} x2={chart.x + chart.w} y1={y} y2={y} stroke={RULE} strokeWidth={2} />
      })}
      {CANDLES.map((candle, i) => {
        const grow = Math.max(0, Math.min(1, drawn - i))
        if (!grow) return null
        const color = candle.close >= candle.open ? UP : DOWN
        const open = candleAt(chart, i, candle.open)
        const close = candleAt(chart, i, mix(candle.open, candle.close, grow))
        const middle = (candle.open + candle.close) / 2
        return (
          <g key={i}>
            <line x1={open.x} x2={open.x} y1={candleAt(chart, i, mix(middle, candle.high, grow)).y} y2={candleAt(chart, i, mix(middle, candle.low, grow)).y}
              stroke={color} strokeWidth={4} />
            <rect x={open.x - body / 2} y={Math.min(open.y, close.y)} width={body} height={Math.max(4, Math.abs(open.y - close.y))} fill={color} />
          </g>
        )
      })}
    </>
  )
}

function OrderTicket({ layout }: { layout: Layout }) {
  const frame = useCurrentFrame()
  const { chart, label } = layout
  const start = S.order[0]
  const shares = Math.round(mix(1, 25, move(frame, start + 22, start + 50, Easing.out(Easing.quad))))
  const price = CLOSES[CLOSES.length - 1]
  const button = buttonBox(chart)
  const pressed = frame >= CLICK && frame < CLICK + 5
  const filled = move(frame, CLICK + 8, CLICK + 22)
  const rows = [
    ['Practice price', `₹${price.toFixed(2)}`],
    ['Shares', String(shares)],
    ['Estimated cost', `₹${(price * shares).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
  ]
  const gap = (chart.h - button.h - 24) / rows.length
  return (
    <>
      {rows.map(([name, value], i) => {
        const y = chart.y + gap * i
        return (
          <g key={name}>
            <line x1={chart.x} x2={chart.x + chart.w} y1={y} y2={y} stroke={RULE} strokeWidth={2} />
            <text x={chart.x} y={y + gap / 2 + 13} fontSize={label} fontWeight={500} fill={MIST}>{name}</text>
            <text x={chart.x + chart.w} y={y + gap / 2 + 20} fontSize={label * 1.6} fontWeight={700} fill={PAPER} textAnchor="end"
              style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</text>
          </g>
        )
      })}
      <rect x={button.x} y={button.y + (pressed ? 5 : 0)} width={button.w} height={button.h} rx={18} fill={BLUE} />
      <text x={button.x + 44} y={button.y + button.h / 2 + 14 + (pressed ? 5 : 0)} fontSize={label + 6} fontWeight={700} fill={NIGHT}>Place paper order</text>
      <clipPath id="filled"><rect x={button.x} y={button.y} width={button.w * filled} height={button.h} /></clipPath>
      <g clipPath="url(#filled)">
        <rect x={button.x} y={button.y} width={button.w} height={button.h} rx={18} fill={PAPER} />
        <text x={button.x + 44} y={button.y + button.h / 2 + 14} fontSize={label + 6} fontWeight={700} fill={NIGHT}>Filled: 25 at ₹112.50</text>
      </g>
    </>
  )
}

const idea = summary(IDEA)
const hold = summary(HOLD)
const percent = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(value * 100).toFixed(1)}%`

function IdeaTest({ layout }: { layout: Layout }) {
  const frame = useCurrentFrame()
  const { chart, label } = layout
  const box = testBox(chart)
  const progress = move(frame, ...DRAW_TEST, even)
  const ideaPoints = IDEA.map((value, i) => testAt(chart, i, value))
  const holdPoints = HOLD.map((value, i) => testAt(chart, i, value))
  const fall = ideaPoints.slice(idea.from, idea.to + 1)
  const fallShown = move(frame, DRAW_TEST[1] - 8, DRAW_TEST[1] + 10)
  const start = testAt(chart, 0, 100).y
  const base = box.y + box.h + 58
  const column = chart.w / 3
  const stats: [string, string, string][] = [
    ['Your idea', percent(idea.total), PAPER],
    ['Buy and hold', percent(hold.total), BLUE],
    ['Idea’s worst fall', percent(-idea.drop), DOWN],
  ]
  return (
    <>
      <line x1={chart.x} x2={chart.x + chart.w} y1={start} y2={start} stroke={RULE} strokeWidth={2} />
      <clipPath id="test-line"><rect x={chart.x - 8} y={box.y - 30} width={(chart.w + 16) * progress} height={box.h + 60} /></clipPath>
      <g clipPath="url(#test-line)" fill="none" strokeLinejoin="round">
        <path d={line(holdPoints)} stroke={BLUE} strokeWidth={5} />
        <path d={line(ideaPoints)} stroke={PAPER} strokeWidth={7} />
      </g>
      <path d={line(fall)} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - fallShown} fill="none" stroke={DOWN} strokeWidth={10}
        strokeLinejoin="round" opacity={fallShown > 0 ? 1 : 0} />
      {stats.map(([name, value, color], i) => {
        const shown = move(frame, DRAW_TEST[1] + i * 5, DRAW_TEST[1] + 14 + i * 5)
        const x = chart.x + column * i
        return (
          <g key={name}>
            <clipPath id={`stat-${i}`}><rect x={x} y={base} width={column} height={150 * shown} /></clipPath>
            <g clipPath={`url(#stat-${i})`}>
              <text x={x} y={base + 42} fontSize={label - 2} fontWeight={500} fill={MIST}>{name}</text>
              <text x={x} y={base + 108} fontSize={label * 1.65} fontWeight={700} fill={color} style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</text>
            </g>
          </g>
        )
      })}
    </>
  )
}

const COMMAND = 'VOL NOVA'

function RiskDesk({ layout }: { layout: Layout }) {
  const frame = useCurrentFrame()
  const { chart, label } = layout
  const typed = COMMAND.slice(0, Math.round(move(frame, ...TYPE, even) * COMMAND.length))
  const progress = move(frame, TYPE[1] + 4, TYPE[1] + 30)
  const band = (low: 'min' | 'q25', high: 'max' | 'q75') =>
    `${line(CONE.map((row, i) => coneAt(chart, i, row[high])))} ${line([...CONE].reverse().map((row, i) => coneAt(chart, CONE.length - 1 - i, row[low]))).replace('M', 'L')} Z`
  return (
    <>
      <rect x={chart.x} y={chart.y - 22} width={chart.w} height={92} rx={14} fill={NIGHT} stroke={RULE} strokeWidth={3} />
      <text x={chart.x + 30} y={chart.y + 39} fontSize={label + 8} fontWeight={700} fill={PAPER} letterSpacing="0.04em">{typed}</text>
      {[10, 30, 50].map((value) => {
        const { y } = coneAt(chart, 0, value)
        return (
          <g key={value} opacity={progress > 0 ? 1 : 0}>
            <line x1={coneAt(chart, 0, 0).x} x2={coneAt(chart, CONE.length - 1, 0).x} y1={y} y2={y} stroke={RULE} strokeWidth={2} />
            <text x={chart.x} y={y + 11} fontSize={label - 4} fontWeight={500} fill={MIST}>{value}%</text>
          </g>
        )
      })}
      <clipPath id="cone"><rect x={chart.x} y={chart.y + 90} width={chart.w * progress} height={chart.h - 20} /></clipPath>
      <g clipPath="url(#cone)">
        <path d={band('min', 'max')} fill="#22396f" />
        <path d={band('q25', 'q75')} fill="#35529a" />
        <path d={line(CONE.map((row, i) => coneAt(chart, i, row.median)))} fill="none" stroke={BLUE} strokeWidth={5} strokeDasharray="14 12" />
        <path d={line(CONE.map((row, i) => coneAt(chart, i, row.now)))} fill="none" stroke={PAPER} strokeWidth={7} strokeLinejoin="round" />
        {CONE.map((row, i) => (i % 2 ? (
          <text key={row.days} x={coneAt(chart, i, 0).x} y={chart.y + chart.h + 10} fontSize={label - 4} fontWeight={500} fill={MIST}
            textAnchor={i === CONE.length - 1 ? 'end' : 'middle'}>{row.days} days</text>
        ) : null))}
      </g>
    </>
  )
}

// ── closing ──

function markBox(layout: Layout): Box {
  const size = layout.tall ? 190 : 210
  return { x: layout.copy.x, y: layout.height / 2 - size - (layout.tall ? 130 : 60), w: size, h: size }
}

const closingSize = (layout: Layout) => (layout.tall ? 124 : 176)
const closingTop = (layout: Layout) => {
  const mark = markBox(layout)
  return mark.y + mark.h + 44
}

/** Where the full stop after "Just practice" goes. The dot ends the film there. */
function fullStop(layout: Layout): Point {
  const size = closingSize(layout)
  const context = document.createElement('canvas').getContext('2d')!
  context.font = `600 ${size}px ${DISPLAY}`
  context.letterSpacing = `${-0.035 * size}px`
  // The second line's baseline, from Fraunces' letter height and the 1.05 line height below.
  const baseline = closingTop(layout) + size * (1.05 + 0.8865)
  return { x: layout.copy.x + context.measureText('Just practice').width + size * 0.15, y: baseline - 16 }
}

function Ending({ layout }: { layout: Layout }) {
  const frame = useCurrentFrame()
  const [from, to] = S.end
  if (frame < from) return null
  const mark = markBox(layout)
  const shown = move(frame, from + 8, from + 24)
  const gone = move(frame, to - 14, to - 2)
  return (
    <>
      <svg viewBox="0 0 64 64" style={{
        position: 'absolute', left: mark.x, top: mark.y, width: mark.w, height: mark.h,
        clipPath: `inset(${gone * 100}% ${(1 - shown) * 100}% 0 0)`,
      }}>
        <rect width="64" height="64" rx="14" fill={PANEL} />
        <path d="M18 24 31 37 46 21" fill="none" stroke={PAPER} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M18 17v33m28-37v34" stroke={PAPER} strokeWidth="2.5" strokeLinecap="round" />
        <rect x="14" y="23" width="8" height="21" rx="1.5" fill={BLUE} />
        <rect x="42" y="18" width="8" height="23" rx="1.5" fill={PAPER} />
      </svg>
      <div style={{ position: 'absolute', left: mark.x, top: closingTop(layout), color: PAPER, whiteSpace: 'nowrap' }}>
        <div style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: closingSize(layout), lineHeight: 1.05, letterSpacing: '-0.035em' }}>
          <Rise from={from + 12} to={to - 2}>No real money.</Rise>
          <Rise from={from + 16} to={to - 2}>Just practice</Rise>
        </div>
        <div style={{ marginTop: 56, fontFamily: TEXT, fontWeight: 600, fontSize: layout.note + 4, color: MIST }}>
          <Rise from={from + 20} to={to - 2}>KellyOS</Rise>
        </div>
      </div>
    </>
  )
}

// ── the dot ──

function dotIn(scene: Scene, frame: number, layout: Layout): Point {
  const { chart } = layout
  if (scene === 'practise') return along(CLOSES.map((close, i) => candleAt(chart, i, close)), move(frame, ...DRAW_CANDLES, even))
  if (scene === 'order') {
    const button = buttonBox(chart)
    return { x: button.x + button.w - 70, y: button.y + button.h / 2 }
  }
  if (scene === 'test') return along(IDEA.map((value, i) => testAt(chart, i, value)), move(frame, ...DRAW_TEST, even))
  if (scene === 'risk') {
    const caret = { x: chart.x + chart.w - 48, y: chart.y + 24 }
    const now = coneAt(chart, 1, CONE[1].now)
    const t = move(frame, TYPE[1] + 18, TYPE[1] + 36)
    return { x: mix(caret.x, now.x, t), y: mix(caret.y, now.y, t) }
  }
  return fullStop(layout)
}

function Dot({ layout }: { layout: Layout }) {
  const frame = useCurrentFrame()
  const scenes = Object.keys(S) as Scene[]
  const index = scenes.findIndex((scene) => frame < S[scene][1])
  const [from] = S[scenes[index]]
  let at = dotIn(scenes[index], frame, layout)
  if (index > 0) {
    // Move over from where the last scene ended.
    const before = dotIn(scenes[index - 1], from - 1, layout)
    const t = move(frame, from, from + 18)
    at = { x: mix(before.x, at.x, t), y: mix(before.y, at.y, t) }
  }
  const size = 17 * move(frame, 6, 16) * (1 - move(frame, FRAMES - 14, FRAMES - 2))
  const ring = move(frame, CLICK, CLICK + 16, Easing.out(Easing.cubic))
  return (
    <svg width={layout.width} height={layout.height} style={{ position: 'absolute', inset: 0 }}>
      {ring > 0 && ring < 1 && <circle cx={at.x} cy={at.y} r={18 + ring * 44} fill="none" stroke={AMBER} strokeWidth={7 * (1 - ring)} />}
      <circle cx={at.x} cy={at.y} r={size + 7 * Math.min(1, size)} fill={NIGHT} />
      <circle cx={at.x} cy={at.y} r={size * (frame >= CLICK && frame < CLICK + 5 ? 0.72 : 1)} fill={AMBER} />
    </svg>
  )
}

export function Film() {
  const frame = useCurrentFrame()
  const layout = useLayout()
  const { width, height, panel, tall } = layout
  const columns = tall ? 6 : 12
  // The lines draw in at the start and out at the end, so the loop has no jump.
  const drawn = (i: number) => move(frame, i, i + 16) * (1 - move(frame, FRAMES - 18, FRAMES - 1))
  const open = move(frame, 4, 20) * (1 - move(frame, S.end[0] - 4, S.end[0] + 12))
  return (
    <AbsoluteFill style={{ backgroundColor: NIGHT }}>
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        {Array.from({ length: columns + 1 }, (_, i) => {
          const x = layout.copy.x + ((width - layout.copy.x * 2) * i) / columns
          return <line key={i} x1={x} x2={x} y1={0} y2={height * drawn(i)} stroke="#14234a" strokeWidth={2} />
        })}
        <rect x={panel.x} y={panel.y} width={panel.w * open} height={panel.h} fill={PANEL} />
      </svg>

      <Copy scene="practise" layout={layout} lines={['Rehearse', 'the trade.']} note="Practise with virtual money." />
      <Copy scene="order" layout={layout} lines={['Place it.', 'See the fill.']} note="Every order is a paper order." />
      <Copy scene="test" layout={layout} lines={['Catch a', 'bad idea.']} note="This one lost to buy and hold." />
      <Copy scene="risk" layout={layout} lines={['Then check', 'the risk.']} note="One command shows the range." />

      <Stage scene="practise" title="Practice chart" layout={layout}><PractiseChart layout={layout} /></Stage>
      <Stage scene="order" title="Buy NOVA" layout={layout}><OrderTicket layout={layout} /></Stage>
      <Stage scene="test" title="Idea test" layout={layout}><IdeaTest layout={layout} /></Stage>
      <Stage scene="risk" title="Desk" layout={layout}><RiskDesk layout={layout} /></Stage>

      <Ending layout={layout} />
      <Dot layout={layout} />
    </AbsoluteFill>
  )
}
