/// <reference lib="webworker" />
// Runs user strategy code off the main thread. The page never evals user code; only this worker does,
// and the page can terminate it at any time (runaway loops, timeouts).

type Order = { side: 'BUY' | 'SELL'; qty: number }
interface TickIn { price: number; time: number; closes: number[]; position: { qty: number; avg: number }; cash: number; marketOpen: boolean }

const helpers = {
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

let onTick: ((ctx: unknown) => void) | null = null
let state: Record<string, unknown> = {}

function compile(code: string) {
  const factory = new Function('helpers', `"use strict";
    const { sma, ema, rsi, highest, lowest } = helpers;
    ${code}
    ;return typeof onTick === 'function' ? onTick : null;`)
  return factory(helpers) as typeof onTick
}

function runTick(t: TickIn) {
  const orders: Order[] = []
  const logs: string[] = []
  const ctx = {
    ...t,
    state,
    buy: (qty = 1) => { orders.push({ side: 'BUY', qty: Math.floor(qty) }) },
    sell: (qty = 1) => { orders.push({ side: 'SELL', qty: Math.floor(qty) }) },
    log: (...a: unknown[]) => { logs.push(a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')) },
  }
  onTick!(ctx)
  return { orders: orders.filter((o) => o.qty > 0).slice(0, 5), logs: logs.slice(0, 20) }
}

self.onmessage = (e: MessageEvent) => {
  const m = e.data
  try {
    if (m.type === 'init') {
      state = {}
      onTick = compile(m.code)
      if (!onTick) throw new Error('Your script must define a function named onTick(ctx).')
      self.postMessage({ type: 'ready' })
    } else if (m.type === 'tick') {
      self.postMessage({ type: 'tick', ...runTick(m.tick) })
    } else if (m.type === 'backtest') {
      // Simulated fills at each bar's close, same rules as live: no shorting, cash-limited, simple costs.
      state = {}
      onTick = compile(m.code)
      if (!onTick) throw new Error('Your script must define a function named onTick(ctx).')
      const bars: { time: number; close: number }[] = m.bars
      const cost = m.currency === 'INR' ? 0.0012 : 0.0001
      let cash = m.cash as number, qty = 0, avg = 0
      const trades: { time: number; side: string; qty: number; price: number; pnl?: number }[] = []
      const equity: { time: number; value: number }[] = []
      const logs: string[] = []
      for (let i = 0; i < bars.length; i++) {
        const price = bars[i].close
        const r = runTick({ price, time: bars[i].time, closes: bars.slice(0, i + 1).map((b) => b.close), position: { qty, avg }, cash, marketOpen: true })
        if (logs.length < 200) logs.push(...r.logs.map((l) => `[${new Date(bars[i].time * 1000).toISOString().slice(0, 10)}] ${l}`))
        for (const o of r.orders) {
          if (o.side === 'BUY') {
            const q = Math.min(o.qty, Math.floor(cash / (price * (1 + cost))))
            if (q < 1) continue
            cash -= q * price * (1 + cost)
            avg = (avg * qty + q * price * (1 + cost)) / (qty + q)
            qty += q
            trades.push({ time: bars[i].time, side: 'BUY', qty: q, price })
          } else {
            const q = Math.min(o.qty, qty)
            if (q < 1) continue
            cash += q * price * (1 - cost)
            trades.push({ time: bars[i].time, side: 'SELL', qty: q, price, pnl: (price * (1 - cost) - avg) * q })
            qty -= q
            if (!qty) avg = 0
          }
        }
        equity.push({ time: bars[i].time, value: cash + qty * price })
      }
      self.postMessage({ type: 'backtest', trades, equity, logs, final: { cash, qty, value: equity.length ? equity[equity.length - 1].value : cash } })
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: (err as Error).message })
  }
}
