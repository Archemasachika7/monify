import { test } from 'node:test'
import assert from 'node:assert/strict'
import { curveStats, gapStudy, randomCandles, randomMarket, rotate, swingQuestion } from '../src/lib/gymLab'
import { swings } from '../src/lib/structure'

test('random candles are repeatable and well formed', () => {
  const a = randomCandles(42, 50)
  assert.deepEqual(a, randomCandles(42, 50))
  for (const c of a) assert.ok(c.low <= Math.min(c.open, c.close) && c.high >= Math.max(c.open, c.close))
})

test('holding every stock is the same rule whatever the ranking', () => {
  const closes = randomMarket(7, 5, 120)
  const a = rotate(closes, { slots: 5, lookback: 20, every: 21, costBps: 0 })
  const b = rotate(closes, { slots: 9, lookback: 20, every: 21, costBps: 0 })
  assert.deepEqual(a.equity, b.equity)
})

test('costs only ever lower the result', () => {
  const closes = randomMarket(3, 20, 300)
  const free = rotate(closes, { slots: 3, lookback: 20, every: 5, costBps: 0 })
  const paid = rotate(closes, { slots: 3, lookback: 20, every: 5, costBps: 30 })
  assert.ok(paid.equity.at(-1)! < free.equity.at(-1)!)
  assert.ok(free.turnover > 0 && free.rebalances === Math.floor((300 - 1 - 20) / 5) + 1)
})

test('curve stats on a known curve', () => {
  const s = curveStats([100, 120, 90, 110])
  assert.ok(Math.abs(s.maxDrawdown - -0.25) < 1e-12)
  assert.ok(s.cagr > 0)
})

test('a swing question asks about a confirmed swing with the right label', () => {
  const q = swingQuestion(11)
  assert.equal(q.bars.length, q.at + 3)
  const found = swings(q.bars, 2).find((s) => s.index === q.at && s.high === q.high)
  assert.equal(found?.label, q.answer)
  assert.ok(q.options.includes(q.answer))
})

test('gap fill rates grow with the horizon and stay between 0 and 1', () => {
  const { total, rates } = gapStudy(5, 20)
  assert.ok(total > 0)
  for (let i = 1; i < rates.length; i++) assert.ok(rates[i].rate >= rates[i - 1].rate)
  for (const r of rates) assert.ok(r.rate >= 0 && r.rate <= 1)
})
