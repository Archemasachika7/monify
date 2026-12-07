import type { Bar } from './api'
import { completedBars, type Market } from './terminalMath'
import { charges } from './charges'

// Rules shared by script backtests and live runs, so a script makes decisions the same way in both:
// - It decides once per finished bar and sees only finished bars.
// - A backtest trades at the next bar's opening price. A live order trades at the first live price after the decision.
// - An order without enough cash or shares is skipped, never made smaller.
// - A buy may carry a stop and a target: buy(qty, { stop, target }). Within a bar the stop is checked before the
//   target (the cautious guess, because a daily bar does not say which came first), and a gap through the stop
//   fills at the open, not at the stop. Every trade pays the same estimated charges as a demo order.

export type Exit = { stop?: number; target?: number }
export type ScriptOrder = { side: 'BUY' | 'SELL'; qty: number } & Exit
export type Waiting = { buy: number; sell: number }
export type Tick = {
  price: number; time: number; closes: number[]; position: { qty: number; avg: number }
  cash: number; marketOpen: boolean; waiting: Waiting
}
export type OnTick = (ctx: unknown) => void
export type ScriptBar = Pick<Bar, 'time' | 'open' | 'close'> & { high?: number; low?: number }
export type BarSize = 'day' | '15m'

/** Chart range used for both backtests and live runs. */
export const BAR_SIZES: Record<BarSize, { label: string; range: string; period: string }> = {
  day: { label: 'Daily bars', range: '1Y', period: 'last year, daily bars' },
  '15m': { label: '15-min bars', range: '1W', period: 'last 5 sessions, 15-minute bars' },
}
export const MAX_SHARES = 10_000
const MAX_ORDERS_PER_BAR = 5
const FIFTEEN_MINUTES = 15 * 60
/** Free prices can be about 15 minutes late. Wait this long for the last bar of a session. */
const LATE_PRICES = 20 * 60

export const helpers = {
  sma: (a: number[], n: number) => (a.length < n ? NaN : a.slice(-n).reduce((s, x) => s + x, 0) / n),
  ema: (a: number[], n: number) => {
    if (a.length < n) return NaN
    const k = 2 / (n + 1)
    let e = a.slice(0, n).reduce((s, x) => s + x, 0) / n
    for (let i = n; i < a.length; i++) e = a[i] * k + e * (1 - k)
    return e
  },
  rsi: (a: number[], n = 14) => {
    if (a.length <= n) return NaN
    let g = 0, l = 0
    for (let i = a.length - n; i < a.length; i++) { const d = a[i] - a[i - 1]; if (d > 0) g += d; else l -= d }
    return l === 0 ? 100 : 100 - 100 / (1 + g / l)
  },
  highest: (a: number[], n: number) => Math.max(...a.slice(-n)),
  lowest: (a: number[], n: number) => Math.min(...a.slice(-n)),
}

/** Only bars that have finished. A bar that is still changing could give a signal that later disappears. */
export function finishedBars(bars: Bar[], size: BarSize, market: Market, now = Date.now()): Bar[] {
  if (size === 'day') return completedBars(bars, market, now)
  const seconds = now / 1000
  const last = bars.reduce((time, bar) => Math.max(time, bar.time), 0)
  return bars
    // Yahoo gives the unfinished bar the time of its last trade, which is usually not on a 15-minute mark.
    .filter((bar) => bar.time % FIFTEEN_MINUTES === 0 && bar.open > 0 && bar.close > 0
      && bar.time + FIFTEEN_MINUTES <= seconds && (bar.time < last || bar.time + FIFTEEN_MINUTES + LATE_PRICES <= seconds))
    .sort((a, b) => a.time - b.time)
}

/** Runs the script for one finished bar. It places no orders while another order for this stock is waiting. */
export function decide(onTick: OnTick, tick: Tick, state: Record<string, unknown>) {
  const orders: ScriptOrder[] = []
  const logs: string[] = []
  const add = (side: ScriptOrder['side']) => (qty = 1, exit?: Exit) => {
    const order: ScriptOrder = { side, qty: Math.floor(Number(qty)) }
    if (side === 'BUY' && exit && typeof exit === 'object') {
      if (Number.isFinite(exit.stop) && Number(exit.stop) > 0) order.stop = Number(exit.stop)
      if (Number.isFinite(exit.target) && Number(exit.target) > 0) order.target = Number(exit.target)
    }
    orders.push(order)
  }
  onTick({
    ...tick, state, buy: add('BUY'), sell: add('SELL'),
    log: (...a: unknown[]) => { logs.push(a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')) },
  })
  const wanted = orders.filter((o) => o.qty > 0).slice(0, MAX_ORDERS_PER_BAR).map((o) => ({ ...o, qty: Math.min(o.qty, MAX_SHARES) }))
  const blocked = tick.waiting.buy + tick.waiting.sell > 0 ? wanted.length : 0
  return { orders: blocked ? [] : wanted, blocked, logs: logs.slice(0, 20) }
}

export interface BacktestTrade {
  time: number; side: 'BUY' | 'SELL'; qty: number; price: number; pnl?: number
  /** Why a bracket sold: the stop, the target, or a gap through the stop at the open. */
  reason?: 'stop' | 'target' | 'gap'
  /** The result in R: profit or loss divided by the money at risk between entry and stop. */
  r?: number
}

/** Share of bars used to choose and tune a script; the rest is the unseen part. */
export const IN_SAMPLE = 0.7

/**
 * The same chart upside down: each price p becomes base² / p, so a rise becomes an equal fall in percent.
 * Running long-only rules on it tests how they would do as shorts on the real chart.
 */
export function flipBars(bars: ScriptBar[]): ScriptBar[] {
  const base = bars[0]?.open ?? 1
  const k = base * base
  return bars.map((bar) => ({
    time: bar.time, open: k / bar.open, close: k / bar.close,
    ...(bar.low != null ? { high: k / bar.low } : {}), ...(bar.high != null ? { low: k / bar.high } : {}),
  }))
}

export function backtestStrategy(onTick: OnTick, bars: ScriptBar[], start: number, currency: string) {
  const fee = (side: 'BUY' | 'SELL', value: number) => charges(currency, side, value)
  const state: Record<string, unknown> = {}
  const trades: BacktestTrade[] = []
  const logs: string[] = []
  const closes: number[] = []
  const equity: number[] = []
  let cash = start, qty = 0, avg = 0, skipped = 0
  let exit: Exit = {}
  let risk = 0
  let queue: ScriptOrder[] = []
  const sell = (bar: ScriptBar, count: number, price: number, reason?: BacktestTrade['reason']) => {
    const value = count * price
    const received = value - fee('SELL', value)
    cash += received
    const pnl = received - avg * count
    const share = qty ? count / qty : 1
    const r = risk > 0 ? pnl / (risk * share) : undefined
    trades.push({ time: bar.time, side: 'SELL', qty: count, price, pnl, ...(reason ? { reason } : {}), ...(r != null ? { r } : {}) })
    risk -= risk * share
    qty -= count
    if (!qty) { avg = 0; exit = {}; risk = 0 }
  }
  for (const bar of bars) {
    // Orders from the last finished bar trade at this bar's opening price.
    for (const o of queue) {
      const total = o.qty * bar.open
      if (o.side === 'BUY' ? total + fee('BUY', total) > cash : o.qty > qty) { skipped++; continue }
      if (o.side === 'BUY') {
        const paid = total + fee('BUY', total)
        cash -= paid
        avg = (avg * qty + paid) / (qty + o.qty)
        qty += o.qty
        // A stop must be below the fill and a target above it, or it is ignored.
        exit = {
          ...(o.stop != null && o.stop < bar.open ? { stop: o.stop } : {}),
          ...(o.target != null && o.target > bar.open ? { target: o.target } : {}),
        }
        risk = exit.stop != null ? (avg - exit.stop) * qty : 0
        trades.push({ time: bar.time, side: 'BUY', qty: o.qty, price: bar.open })
      } else {
        sell(bar, o.qty, bar.open)
      }
    }
    // Then the bracket, for the rest of this bar.
    if (qty > 0 && (exit.stop != null || exit.target != null)) {
      const high = bar.high ?? Math.max(bar.open, bar.close)
      const low = bar.low ?? Math.min(bar.open, bar.close)
      if (exit.stop != null && bar.open <= exit.stop) sell(bar, qty, bar.open, 'gap')
      else if (exit.stop != null && low <= exit.stop) sell(bar, qty, exit.stop, 'stop')
      else if (exit.target != null && high >= exit.target) sell(bar, qty, Math.max(exit.target, bar.open), 'target')
    }
    closes.push(bar.close)
    equity.push(cash + qty * bar.close)
    const result = decide(onTick, {
      price: bar.close, time: bar.time, closes: [...closes], position: { qty, avg }, cash, marketOpen: true, waiting: { buy: 0, sell: 0 },
    }, state)
    queue = result.orders
    if (logs.length < 200) logs.push(...result.logs.map((l) => `[${new Date(bar.time * 1000).toISOString().slice(0, 10)}] ${l}`))
  }
  const last = bars[bars.length - 1]
  const value = cash + qty * (last?.close ?? 0)
  // The script's first possible trade is at the second bar's opening price, so buy and hold starts there too.
  // It invests the same starting cash and pays the same estimated charges on the way in and out.
  const entry = bars.length > 1 ? bars[1].open : 0
  let buyHold = 0
  if (entry) {
    const units = start / entry
    const cost = units * entry + fee('BUY', units * entry)
    const back = units * last.close - fee('SELL', units * last.close)
    buyHold = (back / cost - 1) * 100
  }
  // In-sample is the first 70% of bars, out-of-sample the rest. A rule that only works in the first part was fitted, not found.
  const cut = Math.floor(equity.length * IN_SAMPLE)
  const growth = (from: number, to: number) => (from > 0 ? (to / from - 1) * 100 : 0)
  const split = equity.length > 10
    ? { inSample: growth(start, equity[cut - 1]), outOfSample: growth(equity[cut - 1], equity[equity.length - 1]), splitTime: bars[cut].time }
    : null
  const rs = trades.flatMap((trade) => (trade.r != null ? [trade.r] : []))
  const avgR = rs.length ? rs.reduce((sum, r) => sum + r, 0) / rs.length : null
  // Orders from the last bar have no next price, so they are counted but not traded.
  return { trades, logs, skipped, unfilled: queue.length, buyHold, final: { cash, qty, value }, split, avgR, rTrades: rs.length }
}

/** Runs a task again and again. The next run starts only after the last one has finished. */
export function runInTurn(task: () => Promise<void>, delay: number) {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const next = async () => {
    try { await task() } finally {
      if (!stopped) timer = setTimeout(() => void next(), delay)
    }
  }
  void next()
  return () => { stopped = true; clearTimeout(timer) }
}

/** If the result is unknown, sends the same order once more with the same ID, so the server cannot place it twice. */
export async function sendOnce<T>(send: (clientId: string) => Promise<T>, unknown: (error: unknown) => boolean, clientId: string = crypto.randomUUID()) {
  try { return await send(clientId) } catch (error) {
    if (!unknown(error)) throw error
    return send(clientId)
  }
}
