import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dropPlaceholders } from '../server/marketBars'

const bar = (time: number, close: number, volume = 100) => ({ time, open: close, high: close + 1, low: close - 1, close, volume })
const repeat = (time: number, close: number) => ({ time, open: close, high: close, low: close, close, volume: 0 })
const times = (bars: Parameters<typeof dropPlaceholders>[0]) => dropPlaceholders(bars).map((b) => b.time)

test('repeated closes with no volume are removed, including several in a row', () => {
  assert.deepEqual(times([bar(1, 10), repeat(2, 10), bar(3, 12)]), [1, 3])
  assert.deepEqual(times([bar(1, 10), repeat(2, 10), repeat(3, 10), bar(4, 11)]), [1, 4])
})

test('real sessions are kept', () => {
  // Index bars can report no volume, and a thinly traded stock can trade at one price.
  assert.deepEqual(times([bar(1, 10), bar(2, 10, 0)]), [1, 2])
  assert.deepEqual(times([bar(1, 10), { ...repeat(2, 10), volume: 5 }]), [1, 2])
  assert.deepEqual(times([bar(1, 10), repeat(2, 11)]), [1, 2])
  assert.deepEqual(times([repeat(1, 10)]), [1])
  assert.deepEqual(times([]), [])
})
