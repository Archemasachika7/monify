// Numbers for feed posts. The browser never sends returns, win rates or drawdowns: it sends the list of
// trades from a backtest, and the server prices every trade again from its own copy of the chart and works
// out the numbers itself. A trade at a price the chart never had, or one that spends cash the run did not
// have, refuses the post. Practice posts are worked out from the user's own filled orders.
import { charges } from '../src/lib/charges'
import type { Bar } from './market'

export class RunError extends Error {}

export const START_CASH: Record<string, number> = { INR: 1_000_000, USD: 10_000 }
/** How far a price may drift between the run and the post, for small data fixes by the price source. */
const DRIFT = 0.005
const MAX_TRADES = 400
const MAX_POINTS = 260

export interface SentTrade { time: number; side: 'BUY' | 'SELL'; qty: number; price: number; reason?: 'stop' | 'target' | 'gap' }

export interface RunStats {
  kind: 'backtest' | 'practice'
  title: string
  symbol: string | null
  currency: string
  barSize: 'day' | '15m' | null
  from: number
  to: number
  /** Percent. */
  ret: number
  buyHold: number | null
  maxDrawdown: number
  winRate: number | null
  trades: number
  closedTrades: number
  /** [unix seconds, value as % of start], at most MAX_POINTS. */
  curve: [number, number][]
  /** Trade marks on the curve: [unix seconds, 1 buy | -1 sell]. */
  marks: [number, 1 | -1][]
  costsIncluded: true
  cash?: { start: number; end: number }
}

const thin = <T,>(points: T[], max = MAX_POINTS) => {
  if (points.length <= max) return points
  const step = (points.length - 1) / (max - 1)
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)])
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

export function drawdown(values: number[]) {
  let peak = -Infinity, worst = 0
  for (const v of values) {
    peak = Math.max(peak, v)
    if (peak > 0) worst = Math.min(worst, (v - peak) / peak)
  }
  return worst * 100
}

function parseTrades(raw: unknown): SentTrade[] {
  if (!Array.isArray(raw) || !raw.length) throw new RunError('This run has no trades to share.')
  if (raw.length > MAX_TRADES) throw new RunError(`Runs with more than ${MAX_TRADES} trades cannot be shared yet.`)
  return raw.map((t) => {
    const x = t as Record<string, unknown>
    const side = x.side === 'BUY' || x.side === 'SELL' ? x.side : null
    const time = Number(x.time), qty = Number(x.qty), price = Number(x.price)
    const reason = x.reason === 'stop' || x.reason === 'target' || x.reason === 'gap' ? x.reason : undefined
    if (!side || !Number.isInteger(time) || !Number.isInteger(qty) || qty <= 0 || !(price > 0)) throw new RunError('A trade in this run is not readable.')
    return { time, side, qty, price, ...(reason ? { reason } : {}) }
  })
}

/**
 * Prices the sent trades on the server's bars and returns the post's numbers.
 * `bars` are the finished bars the server loaded for the symbol; `from` is the first bar of the run.
 */
export function verifyBacktest(input: { symbol: string; currency: string; barSize: 'day' | '15m'; from: number; trades: unknown; title: string }, allBars: Bar[]): RunStats {
  const start = START_CASH[input.currency]
  if (!start) throw new RunError('Only rupee and dollar runs can be shared.')
  const trades = parseTrades(input.trades)
  const bars = allBars.filter((b) => b.time >= input.from).sort((a, b) => a.time - b.time)
  if (bars.length < 2 || bars[0].time !== input.from) throw new RunError('The prices for this run are no longer available. Run the backtest again and share it straight away.')
  const byTime = new Map(bars.map((b, i) => [b.time, i]))
  const fee = (side: 'BUY' | 'SELL', value: number) => charges(input.currency, side, value)

  let cash = start, qty = 0, avg = 0, wins = 0, closed = 0, last = -Infinity
  for (const t of trades) {
    const i = byTime.get(t.time)
    if (i == null) throw new RunError('A trade in this run is on a bar the chart does not have.')
    if (t.time < last) throw new RunError('The trades in this run are out of order.')
    last = t.time
    const bar = bars[i]
    let price: number
    if (!t.reason) {
      // Ordinary orders trade at the bar's opening price, so the server's own open is used.
      if (Math.abs(t.price - bar.open) / bar.open > DRIFT) throw new RunError('A trade price does not match the chart. Shared numbers come from the chart, not from the run.')
      price = bar.open
    } else if (t.reason === 'gap') {
      if (t.side !== 'SELL' || Math.abs(t.price - bar.open) / bar.open > DRIFT) throw new RunError('A trade price does not match the chart. Shared numbers come from the chart, not from the run.')
      price = bar.open
    } else {
      if (t.side !== 'SELL' || t.price < bar.low * (1 - DRIFT) || t.price > bar.high * (1 + DRIFT)) throw new RunError('A trade price is outside that bar\'s range.')
      price = t.price
    }
    const value = t.qty * price
    if (t.side === 'BUY') {
      const paid = value + fee('BUY', value)
      if (paid > cash * (1 + DRIFT)) throw new RunError('A buy in this run spends more cash than the run had.')
      cash -= paid
      avg = (avg * qty + paid) / (qty + t.qty)
      qty += t.qty
    } else {
      if (t.qty > qty) throw new RunError('A sell in this run sells more shares than the run held.')
      const received = value - fee('SELL', value)
      cash += received
      const pnl = received - avg * t.qty
      closed++
      if (pnl > 0) wins++
      qty -= t.qty
      if (!qty) avg = 0
    }
  }

  // Replay the account bar by bar for the curve.
  const values: number[] = []
  {
    let c = start, q = 0, a = 0, k = 0
    for (const bar of bars) {
      while (k < trades.length && trades[k].time === bar.time) {
        const t = trades[k++]
        const price = !t.reason || t.reason === 'gap' ? bar.open : t.price
        const value = t.qty * price
        if (t.side === 'BUY') { const paid = value + fee('BUY', value); c -= paid; a = (a * q + paid) / (q + t.qty); q += t.qty }
        else { c += value - fee('SELL', value); q -= t.qty; if (!q) a = 0 }
      }
      values.push(c + q * bar.close)
    }
  }
  const end = values[values.length - 1]
  const entry = bars[1].open
  const units = start / entry
  const cost = units * entry + fee('BUY', units * entry)
  const back = units * bars[bars.length - 1].close - fee('SELL', units * bars[bars.length - 1].close)

  return {
    kind: 'backtest',
    title: input.title.trim().slice(0, 80) || 'Untitled strategy',
    symbol: input.symbol,
    currency: input.currency,
    barSize: input.barSize,
    from: bars[0].time,
    to: bars[bars.length - 1].time,
    ret: round((end / start - 1) * 100),
    buyHold: round((back / cost - 1) * 100),
    maxDrawdown: round(drawdown(values)),
    winRate: closed ? round((wins / closed) * 100, 0) : null,
    trades: trades.length,
    closedTrades: closed,
    curve: thin(bars.map((b, i) => [b.time, round((values[i] / start) * 100, 3)] as [number, number])),
    marks: thin(trades.map((t) => [t.time, t.side === 'BUY' ? 1 : -1] as [number, 1 | -1]), 120),
    costsIncluded: true,
  }
}

export interface PracticeOrder { side: 'BUY' | 'SELL'; pnl: number | null; filled_at: string }

/** A practice account's results over a period, from its own filled orders in one currency. */
export function practiceStats(orders: PracticeOrder[], currency: string, startCash: number, from: number, to: number, cash?: { start: number; end: number }): RunStats {
  if (!orders.length) throw new RunError('There are no filled practice orders in that period.')
  const sorted = [...orders].sort((a, b) => Date.parse(a.filled_at) - Date.parse(b.filled_at))
  let realised = 0, wins = 0, closed = 0
  const curve: [number, number][] = [[from, 100]]
  const marks: [number, 1 | -1][] = []
  for (const o of sorted) {
    const t = Math.floor(Date.parse(o.filled_at) / 1000)
    marks.push([t, o.side === 'BUY' ? 1 : -1])
    if (o.side === 'SELL' && o.pnl != null) {
      closed++
      if (o.pnl > 0) wins++
      realised += o.pnl
      curve.push([t, round(((startCash + realised) / startCash) * 100, 3)])
    }
  }
  curve.push([to, round(((startCash + realised) / startCash) * 100, 3)])
  return {
    kind: 'practice',
    title: 'Practice account',
    symbol: null,
    currency,
    barSize: null,
    from, to,
    ret: round((realised / startCash) * 100),
    buyHold: null,
    maxDrawdown: round(drawdown(curve.map(([, v]) => v))),
    winRate: closed ? round((wins / closed) * 100, 0) : null,
    trades: sorted.length,
    closedTrades: closed,
    curve: thin(curve),
    marks: thin(marks, 120),
    costsIncluded: true,
    ...(cash ? { cash } : {}),
  }
}

/** Public text rules for captions, comments and bios on the feed: no tips, targets or selling. */
export function tipText(text: string) {
  if (/\b(buy|sell|hold|short|accumulate|book profits?)\s+(now|today|tomorrow|this|it|at|above|below|for)\b/i.test(text)) return 'Posts cannot tell people to buy, sell or hold.'
  if (/\b(price\s+)?target\s*(price)?\s*[:=@]?\s*\d|\btgt\b|\bsl\s*[:=@]?\s*\d|stop\s*loss\s*(at|[:=@])\s*\d/i.test(text)) return 'Posts cannot give price targets or stop levels for others.'
  if (/\b(sure\s*shot|guaranteed|multibagger|jackpot|100%\s*(profit|returns?)|paid\s+(group|calls?|tips?)|subscribe|dm\s+me|upi|premium\s+(group|calls?))\b/i.test(text)) return 'Posts cannot promise returns or sell anything.'
  return null
}
