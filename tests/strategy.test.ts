import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { Bar } from '../src/lib/api'
import { estimate } from '../src/lib/gmp'
import { normal, rng } from '../src/lib/gym'
import { backtestStrategy, decide, finishedBars, flipBars, helpers, MAX_SHARES, runInTurn, sendOnce, type OnTick, type Tick } from '../src/lib/strategy'
import { charges } from '../src/lib/charges'
import { performance, type DailyBar } from '../src/lib/terminalMath'
import { walkForward } from '../src/lib/walkForward'

const DAY = 86_400
const makeBars = (seed: number, count: number): DailyBar[] => {
  const random = rng(seed)
  let close = 100
  return Array.from({ length: count }, (_, i) => {
    const open = close * Math.exp(normal(random) * 0.006)
    close = open * Math.exp(normal(random) * 0.012)
    const time = 1_600_000_000 + i * DAY
    return { time, open, high: Math.max(open, close) * 1.003, low: Math.min(open, close) * 0.997, close, volume: 1,
      day: new Date(time * 1000).toISOString().slice(0, 10) }
  })
}
const page = readFileSync(new URL('../src/pages/app/Scripts.tsx', import.meta.url), 'utf8')
/** Loads a template the same way as the script worker. */
const template = (name: string) => {
  const code = new RegExp(`'${name}': \`([\\s\\S]*?)\`,`).exec(page)?.[1]
  assert.ok(code, `${name} not found`)
  return new Function('helpers', `"use strict"; const { sma, ema, rsi, highest, lowest } = helpers; ${code}; return onTick`)(helpers) as OnTick
}
const tick = (closes: number[], extra: Partial<Tick> = {}): Tick => ({
  price: closes[closes.length - 1], time: 1, closes, position: { qty: 0, avg: 0 }, cash: 1_000_000, marketOpen: false, waiting: { buy: 0, sell: 0 }, ...extra,
})

test('templates buy once, then wait while that order is open', () => {
  const signals: [string, number[]][] = [
    ['RSI dip buyer', Array.from({ length: 40 }, (_, i) => 100 - i)],
    ['20-bar breakout', Array.from({ length: 40 }, (_, i) => 100 + i)],
  ]
  for (const [name, closes] of signals) {
    const run = template(name)
    let waiting = 0, placed = 0, blocked = 0
    for (let i = 0; i < 5; i++) {
      const result = decide(run, tick(closes, { waiting: { buy: waiting, sell: 0 } }), {})
      for (const order of result.orders) { placed++; waiting += order.qty }
      blocked += result.blocked
    }
    assert.equal(placed, 1, name)
    assert.equal(blocked, 4, name)
  }
})

test('backtests trade at the next open, and changing later prices never changes earlier trades', () => {
  const run: OnTick = (value) => {
    const ctx = value as Tick & { buy: (n: number) => void; sell: (n: number) => void }
    const [before, now] = ctx.closes.slice(-2)
    if (ctx.closes.length < 2) return
    if (now < before && !ctx.position.qty) ctx.buy(100)
    else if (now > before && ctx.position.qty) ctx.sell(ctx.position.qty)
  }
  const bars = makeBars(3, 250)
  const result = backtestStrategy(run, bars, 1_000_000, 'INR')
  assert.ok(result.trades.length > 50)
  let cash = 1_000_000, qty = 0
  for (const trade of result.trades) {
    const i = bars.findIndex((bar) => bar.time === trade.time)
    assert.equal(trade.price, bars[i].open)
    // The signal came from the two finished bars before this trade.
    assert.equal(bars[i - 1].close < bars[i - 2].close, trade.side === 'BUY')
    const value = trade.qty * trade.price
    cash += trade.side === 'BUY' ? -(value + charges('INR', 'BUY', value)) : value - charges('INR', 'SELL', value)
    qty += trade.side === 'BUY' ? trade.qty : -trade.qty
  }
  assert.ok(Math.abs(result.final.value - (cash + qty * bars[249].close)) < 1e-6)
  const units = 1_000_000 / bars[1].open
  const back = units * bars[249].close - charges('INR', 'SELL', units * bars[249].close)
  assert.ok(Math.abs(result.buyHold - (back / (1_000_000 + charges('INR', 'BUY', 1_000_000)) - 1) * 100) < 1e-9)
  assert.ok(result.split && Number.isFinite(result.split.inSample) && Number.isFinite(result.split.outOfSample))

  const changed = bars.map((bar, i) => (i < 150 ? bar : { ...bar, open: bar.open * 3, close: bar.close * 3 }))
  const early = (trades: typeof result.trades) => trades.filter((trade) => trade.time < bars[150].time)
  assert.deepEqual(early(backtestStrategy(run, changed, 1_000_000, 'INR').trades), early(result.trades))
})

test('backtests skip orders that a live run would refuse, and do not trade the last signal', () => {
  const bars = [100, 100, 100, 100].map((price, i) => ({ time: i, open: price, close: price }))
  const plan: ((ctx: { buy: (n: number) => void; sell: (n: number) => void }) => void)[] = [
    (ctx) => { ctx.buy(11); ctx.sell(1) }, (ctx) => ctx.buy(9), (ctx) => ctx.sell(10), (ctx) => ctx.sell(9),
  ]
  let step = 0
  const result = backtestStrategy((ctx) => plan[step++](ctx as never), bars, 1000, 'USD')
  assert.deepEqual(result.trades.map((trade) => [trade.side, trade.qty]), [['BUY', 9]])
  assert.equal(result.skipped, 3)
  assert.equal(result.unfilled, 1)
  const big = decide((ctx) => (ctx as { buy: (n: number) => void }).buy(50_000), tick([1]), {})
  assert.equal(big.orders[0].qty, MAX_SHARES)
  assert.equal(decide((ctx) => (ctx as { buy: (n: number) => void }).buy(Number.NaN), tick([1]), {}).orders.length, 0)
})

test('only finished bars are used', () => {
  const bar = (time: number): Bar => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 })
  const nine = Date.UTC(2026, 10, 30, 9) / 1000
  const quarter = (n: number) => nine + n * 900
  const times = (bars: Bar[], minutes: number) => finishedBars(bars, '15m', 'IN', (nine + minutes * 60) * 1000).map((item) => item.time)
  // At 9:35, the 9:30 bar is still changing and its time is not on a 15-minute mark.
  assert.deepEqual(times([bar(quarter(1)), bar(quarter(0)), bar(quarter(2) + 300)], 35), [quarter(0), quarter(1)])
  // With no newer bar, wait for late prices before using the last one.
  assert.deepEqual(times([bar(quarter(0)), bar(quarter(1))], 45), [quarter(0)])
  assert.deepEqual(times([bar(quarter(0)), bar(quarter(1))], 50), [quarter(0), quarter(1)])
  // A daily bar is finished only after its day ends in that market.
  const monday = bar(Date.UTC(2026, 10, 30, 3, 45) / 1000)
  assert.equal(finishedBars([monday], 'day', 'IN', Date.UTC(2026, 10, 30, 18)).length, 0)
  assert.equal(finishedBars([monday], 'day', 'IN', Date.UTC(2026, 10, 30, 19)).length, 1)
})

test('live checks never overlap, and none start after the script stops', async () => {
  let running = 0, most = 0, runs = 0
  const stop = runInTurn(async () => {
    most = Math.max(most, ++running)
    await new Promise((done) => setTimeout(done, 25))
    running--
    runs++
  }, 1)
  await new Promise((done) => setTimeout(done, 150))
  stop()
  await new Promise((done) => setTimeout(done, 60))
  const finished = runs
  await new Promise((done) => setTimeout(done, 60))
  assert.equal(most, 1)
  assert.ok(finished >= 2)
  assert.equal(runs, finished)
})

test('an unknown result is retried once with the same order ID, and a refusal is not retried', async () => {
  const ids: string[] = []
  const result = await sendOnce(async (id) => {
    ids.push(id)
    if (ids.length === 1) throw new TypeError('connection lost')
    return 'placed'
  }, (error) => error instanceof TypeError)
  assert.equal(result, 'placed')
  assert.equal(ids.length, 2)
  assert.equal(ids[0], ids[1])

  let calls = 0
  await assert.rejects(sendOnce(async () => { calls++; throw new Error('not enough cash') }, () => false))
  assert.equal(calls, 1)
})

test('the 100-day momentum rule can use its first training day', () => {
  assert.equal(walkForward(makeBars(1, 246), 'momentum', 0), null)
  // Training starts at bar 101, so its first decision compares bar 100 with bar 0.
  const bars = makeBars(9, 500)
  const result = walkForward(bars, 'momentum', 10)!
  assert.equal(result.folds[0].trainFrom, bars[101].day)
  assert.equal(result.folds[0].testFrom, bars[227].day)
  assert.ok(Number.isFinite(performance(result.curve).totalReturn))
})

test('walk-forward results never use later prices', () => {
  for (const family of ['trend', 'momentum', 'breakout'] as const) {
    for (let seed = 1; seed <= 10; seed++) {
      const bars = makeBars(seed, 500)
      const first = walkForward(bars, family, 10)!
      // Change every price from the start of the fourth test period.
      const cut = bars.findIndex((bar) => bar.day === first.folds[3].testFrom)
      const changed = bars.map((bar, i) => (i < cut ? bar
        : { ...bar, open: bar.open * 3, high: bar.high * 3, low: bar.low * 3, close: bar.close * 3 }))
      const second = walkForward(changed, family, 10)!
      // curve[0] is the starting value, and each later value is one test day.
      const days = cut - bars.findIndex((bar) => bar.day === first.folds[0].testFrom)
      assert.deepEqual(second.curve.slice(0, days + 1), first.curve.slice(0, days + 1), `${family} ${seed}`)
      assert.deepEqual(second.folds.slice(0, 3), first.folds.slice(0, 3))
      // The rule for the fourth period is chosen before it starts, so it must not change either.
      assert.equal(second.folds[3].rule, first.folds[3].rule)
      assert.notDeepEqual(second.curve, first.curve)
    }
  }
})

test('IPO factors always add up to the estimate, even at its limits', () => {
  const base = { price: 250, lot: 60, sizeCr: 800, sme: false, qib: 50, nii: 40, retail: 10, mood1m: 2 }
  const cases = [base, { ...base, sme: true }, { ...base, sme: true, qib: 1e30, nii: 1e30, retail: 1e30 },
    { ...base, sme: true, qib: 0, nii: 0, retail: 0, mood1m: -50, sizeCr: 1e9 }]
  for (const input of cases) {
    const result = estimate(input)
    assert.ok(Math.abs(result.factors.reduce((sum, factor) => sum + factor.value, 0) - result.gainPct) < 1e-9)
    assert.ok(result.gainPct >= -30 && result.gainPct <= 150)
  }
  assert.equal(estimate(cases[2]).gainPct, 150)
})

type Bracketed = { buy: (n: number, exit?: { stop?: number; target?: number }) => void; position: { qty: number } }
const once = (exit: { stop?: number; target?: number }) => {
  let done = false
  return (value: unknown) => { const ctx = value as Bracketed; if (!done && !ctx.position.qty) { done = true; ctx.buy(10, exit) } }
}

test('a bar that reaches both the stop and the target counts as a stop, and R measures the loss', () => {
  const bars = [
    { time: 0, open: 100, high: 101, low: 99, close: 100 },
    { time: 1, open: 100, high: 101, low: 99, close: 100 },
    { time: 2, open: 100, high: 115, low: 90, close: 100 },
  ]
  const result = backtestStrategy(once({ stop: 95, target: 110 }), bars, 10_000, 'USD')
  const exit = result.trades.find((trade) => trade.side === 'SELL')
  assert.equal(exit?.reason, 'stop')
  assert.equal(exit?.price, 95)
  assert.ok(exit?.r != null && Math.abs(exit.r - -1) < 0.01)
})

test('a gap through the stop fills at the open, not at the stop', () => {
  const bars = [
    { time: 0, open: 100, high: 101, low: 99, close: 100 },
    { time: 1, open: 100, high: 101, low: 99, close: 100 },
    { time: 2, open: 80, high: 85, low: 78, close: 82 },
  ]
  const exit = backtestStrategy(once({ stop: 95 }), bars, 10_000, 'USD').trades.find((trade) => trade.side === 'SELL')
  assert.equal(exit?.reason, 'gap')
  assert.equal(exit?.price, 80)
  assert.ok(exit?.r != null && exit.r < -3.9)
})

test('a target is taken when the stop is not touched, and stops above the fill are ignored', () => {
  const bars = [
    { time: 0, open: 100, high: 101, low: 99, close: 100 },
    { time: 1, open: 100, high: 101, low: 99, close: 100 },
    { time: 2, open: 101, high: 112, low: 100, close: 111 },
  ]
  const won = backtestStrategy(once({ stop: 95, target: 110 }), bars, 10_000, 'USD').trades.find((trade) => trade.side === 'SELL')
  assert.equal(won?.reason, 'target')
  assert.ok(won?.r != null && Math.abs(won.r - 2) < 0.01)
  const odd = backtestStrategy(once({ stop: 105 }), bars, 10_000, 'USD').trades
  assert.equal(odd.filter((trade) => trade.side === 'SELL').length, 0)
})

test('a flipped chart turns each rise into an equal fall in percent', () => {
  const bars = [{ time: 0, open: 100, high: 110, low: 90, close: 105 }, { time: 1, open: 105, high: 121, low: 100, close: 120 }]
  const flipped = flipBars(bars)
  assert.ok(Math.abs(flipped[1].close / flipped[0].close - bars[0].close / bars[1].close) < 1e-12)
  assert.ok(flipped[0].high! >= flipped[0].open && flipped[0].low! <= flipped[0].open)
  assert.deepEqual(flipBars(flipped).map((bar) => Math.round(bar.close * 1e9) / 1e9), bars.map((bar) => bar.close))
})
