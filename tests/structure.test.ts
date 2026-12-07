import { test } from 'node:test'
import assert from 'node:assert/strict'
import { breaks, gaps, structure, swings } from '../src/lib/structure'

// The same chart is used in native/engine/src/structure.rs.
const chart = ([
  [10, 9, 9.5], [11, 10, 10.5], [13, 11, 12.5], [12, 10.5, 11], [11.5, 10, 10.2],
  [12.5, 10.8, 12], [14, 12.6, 13.8], [13.5, 12, 12.4], [12.8, 11.5, 11.8], [12, 9.5, 9.8],
  [11, 9, 10.5], [10.8, 9.6, 10], [10, 8, 8.2],
] as const).map(([high, low, close]) => ({ high, low, close }))

test('swings are labelled against the last one of their kind', () => {
  // Bar 10 is not a swing low: bar 12 goes lower.
  assert.deepEqual(swings(chart, 2).map((s) => [s.index, s.high, s.label]), [[2, true, ''], [4, false, ''], [6, true, 'HH']])
})

test('a close over a confirmed swing high is a break, and a reversal is a change of character', () => {
  const got = breaks(chart, swings(chart, 2), 2).map((b) => [b.index, b.up, b.choch])
  assert.deepEqual(got, [[6, true, false], [9, false, true]])
})

test('gaps are found and marked filled when price goes through them', () => {
  const first = gaps(chart).find((g) => g.index === 6)
  assert.ok(first?.up)
  assert.deepEqual([first.top, first.bottom, first.state, first.filledAt], [12.6, 11.5, 'filled', 8])
})

test('too few bars give an empty structure', () => {
  assert.deepEqual(structure(chart.slice(0, 2)), { swings: [], breaks: [], gaps: [] })
})
