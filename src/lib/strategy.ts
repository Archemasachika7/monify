import type { Bar } from './api'
import { completedBars, type Market } from './terminalMath'

// Rules shared by script backtests and live runs, so a script makes decisions the same way in both:
// - It decides once per finished bar and sees only finished bars.
// - A backtest trades at the next bar's opening price. A live order trades at the first live price after the decision.
// - An order without enough cash or shares is skipped, never made smaller.

export type ScriptOrder = { side: 'BUY' | 'SELL'; qty: number }
export type Waiting = { buy: number; sell: number }
export type Tick = {
  price: number; time: number; closes: number[]; position: { qty: number; avg: number }
  cash: number; marketOpen: boolean; waiting: Waiting
}
export type OnTick = (ctx: unknown) => void
export type ScriptBar = Pick<Bar, 'time' | 'open' | 'close'>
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
  const add = (side: ScriptOrder['side']) => (qty = 1) => { orders.push({ side, qty: Math.floor(Number(qty)) }) }
  onTick({
    ...tick, state, buy: add('BUY'), sell: add('SELL'),
    log: (...a: unknown[]) => { logs.push(a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')) },
  })
  const wanted = orders.filter((o) => o.qty > 0).slice(0, MAX_ORDERS_PER_BAR).map((o) => ({ ...o, qty: Math.min(o.qty, MAX_SHARES) }))
  const blocked = tick.waiting.buy + tick.waiting.sell > 0 ? wanted.length : 0
  return { orders: blocked ? [] : wanted, blocked, logs: logs.slice(0, 20) }
}

export interface BacktestTrade { time: number; side: 'BUY' | 'SELL'; qty: number; price: number; pnl?: number }

export function backtestStrategy(onTick: OnTick, bars: ScriptBar[], start: number, currency: string) {
  const cost = currency === 'INR' ? 0.0012 : 0.0001
  const state: Record<string, unknown> = {}
  const trades: BacktestTrade[] = []
  const logs: string[] = []
  const closes: number[] = []
  let cash = start, qty = 0, avg = 0, skipped = 0
  let queue: ScriptOrder[] = []
  for (const bar of bars) {
    // Orders from the last finished bar trade at this bar's opening price.
    for (const o of queue) {
      const total = o.qty * bar.open
      if (o.side === 'BUY' ? total * (1 + cost) > cash : o.qty > qty) { skipped++; continue }
      if (o.side === 'BUY') {
        const paid = total * (1 + cost)
        cash -= paid
        avg = (avg * qty + paid) / (qty + o.qty)
        qty += o.qty
        trades.push({ time: bar.time, side: 'BUY', qty: o.qty, price: bar.open })
      } else {
        const received = total * (1 - cost)
        cash += received
        trades.push({ time: bar.time, side: 'SELL', qty: o.qty, price: bar.open, pnl: received - avg * o.qty })
        qty -= o.qty
        if (!qty) avg = 0
      }
    }
    closes.push(bar.close)
    const result = decide(onTick, {
      price: bar.close, time: bar.time, closes: [...closes], position: { qty, avg }, cash, marketOpen: true, waiting: { buy: 0, sell: 0 },
    }, state)
    queue = result.orders
    if (logs.length < 200) logs.push(...result.logs.map((l) => `[${new Date(bar.time * 1000).toISOString().slice(0, 10)}] ${l}`))
  }
  const last = bars[bars.length - 1]
  const value = cash + qty * (last?.close ?? 0)
  // The script's first possible trade is at the second bar's opening price, so buy and hold starts there too.
  const buyHold = bars.length > 1 ? (last.close / (bars[1].open * (1 + cost)) - 1) * 100 : 0
  // Orders from the last bar have no next price, so they are counted but not traded.
  return { trades, logs, skipped, unfilled: queue.length, buyHold, final: { cash, qty, value } }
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
