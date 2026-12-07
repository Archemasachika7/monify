import { test } from 'node:test'
import assert from 'node:assert/strict'
import { YEAR, regime, versus, words } from '../src/lib/regime'

// The same made-up charts are used in native/engine/src/regime.rs.
const line = (step: number) => Array.from({ length: 300 }, (_, i) => {
  const close = 1000 + step * i
  return { high: close + 1, low: close - 1, close }
})

test('a steady rise is an uptrend that moves directly', () => {
  const r = regime(line(2))!
  assert.equal(r.trend, 'up')
  assert.ok(Math.abs(r.efficiency - 1) < 1e-9)
  assert.ok(r.slope50 > 0)
  assert.equal(r.window, YEAR)
  assert.deepEqual(words(r), ['Uptrend', 'Moving directly', 'Narrow daily ranges'])
})

test('a steady fall is a downtrend', () => {
  const r = regime(line(-2))!
  assert.equal(r.trend, 'down')
  assert.ok(r.slope50 < 0)
})

test('back and forth is choppy, and a late jump in ranges ranks high', () => {
  const bars = Array.from({ length: 300 }, (_, i) => {
    const close = i % 2 === 0 ? 1000 : 1004
    const half = i >= 290 ? 30 : 1
    return { high: close + half, low: close - half, close }
  })
  const vix = Array.from({ length: 300 }, (_, i) => (i < 295 ? 14 : 14 + (i - 294)))
  const r = regime(bars, vix)!
  assert.equal(words(r)[1], 'Choppy')
  assert.ok(r.atrRank > 0.95)
  assert.equal(r.vix?.level, 19)
  assert.ok(Math.abs(r.vix!.change - (19 / 14 - 1)) < 1e-12)
  assert.ok(r.vix!.rank > 0.95)
})

test('too few sessions give nothing', () => {
  assert.equal(regime(line(1).slice(0, 209)), null)
})

test('sector moves are measured on shared sessions against the index', () => {
  const sector = [['2026-01-01', 100], ['2026-01-02', 110], ['2026-01-05', 999], ['2026-01-06', 121]].map(([day, close]) => ({ day: day as string, close: close as number }))
  const index = [['2026-01-01', 50], ['2026-01-02', 50], ['2026-01-06', 55]].map(([day, close]) => ({ day: day as string, close: close as number }))
  // 2026-01-05 is missing from the index, so it is skipped. Same case as the Rust test.
  const got = versus(sector, index, 2)!
  assert.ok(Math.abs(got.own - 0.21) < 1e-12 && Math.abs(got.gap - 0.11) < 1e-12)
  assert.equal(versus(sector, index, 3), null)
})
