import assert from 'node:assert/strict'
import { test } from 'node:test'
import { financialYear, isLongTerm, keep, type Fill } from '../src/lib/keep'

// Worked by hand from the rates in src/lib/keep.ts (checked 7 December 2026). Prices are made up.
// native/engine/src/keep.rs checks the same three main cases.
const at = (iso: string) => Date.parse(`${iso}+05:30`)
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)
const line = (r: ReturnType<typeof keep>, key: string) => [...r.charges, ...r.tax].find((l) => l.key === key)!.amount

test('intraday: brokerage, sell-side STT, intraday stamp duty and slab-rate tax', () => {
  const fills: Fill[] = [
    { symbol: 'TCS.NS', side: 'BUY', qty: 100, price: 1000, time: at('2026-06-01T10:00:00') },
    { symbol: 'TCS.NS', side: 'SELL', qty: 100, price: 1010, time: at('2026-06-01T14:00:00') },
  ]
  const r = keep(fills)
  assert.equal(r.sales[0].bucket, 'intraday')
  close(r.gross, 1000)
  close(line(r, 'brokerage'), 40)
  close(line(r, 'stt'), 25.25)
  close(line(r, 'stamp'), 3)
  close(line(r, 'dp'), 0)
  close(r.chargesTotal, 82.968606)
  close(line(r, 'intraday'), (1000 - 82.968606) * 0.3)
  close(r.taxTotal, 286.1137949)
  close(r.kept, 630.9175991)
})

test('delivery held under a year: STT both sides, DP charge, 20% short-term tax', () => {
  const r = keep([
    { symbol: 'INFY.NS', side: 'BUY', qty: 10, price: 2000, time: at('2026-05-04T11:00:00') },
    { symbol: 'INFY.NS', side: 'SELL', qty: 10, price: 2200, time: at('2026-08-03T11:00:00') },
  ])
  assert.equal(r.sales[0].bucket, 'short')
  close(line(r, 'stt'), 42)
  close(line(r, 'dp'), 15.34)
  close(r.chargesTotal, 61.911052)
  // STT is not deductible from capital gains.
  close(line(r, 'stcg'), (2000 - (61.911052 - 42)) * 0.2)
  close(r.kept, 1526.230447)
})

test('held over a year: 12.5% only on gains above the ₹1,25,000 exemption', () => {
  const r = keep([
    { symbol: 'ITC.NS', side: 'BUY', qty: 1000, price: 100, time: at('2025-04-10T10:00:00') },
    { symbol: 'ITC.NS', side: 'SELL', qty: 1000, price: 300, time: at('2026-06-15T10:00:00') },
  ])
  assert.equal(r.sales[0].bucket, 'long')
  close(r.chargesTotal, 445.3024)
  close(line(r, 'ltcg'), (200000 - 45.3024 - 125000) * 0.125)
  close(r.taxTotal, 9744.110688)
  close(r.kept, 200000 - 445.3024 - 9744.110688)
})

test('long-term gains inside the exemption pay no tax, and each financial year gets its own exemption', () => {
  const small = keep([
    { symbol: 'ITC.NS', side: 'BUY', qty: 100, price: 100, time: at('2024-01-10T10:00:00') },
    { symbol: 'ITC.NS', side: 'SELL', qty: 100, price: 150, time: at('2026-01-10T10:00:00') },
  ])
  assert.equal(small.taxTotal, 0)
  // ₹1,00,000 of long-term gain in each of two financial years: both fully exempt.
  const two = keep([
    { symbol: 'A.NS', side: 'BUY', qty: 2000, price: 100, time: at('2024-01-10T10:00:00') },
    { symbol: 'A.NS', side: 'SELL', qty: 1000, price: 200, time: at('2026-03-20T10:00:00') },
    { symbol: 'A.NS', side: 'SELL', qty: 1000, price: 200, time: at('2026-04-20T10:00:00') },
  ])
  assert.equal(line(two, 'ltcg'), 0)
})

test('holding period, financial year and loss set-off rules', () => {
  // Sold on the first anniversary is still short term; the day after is long term.
  assert.equal(isLongTerm(at('2025-06-01T10:00:00'), at('2026-06-01T10:00:00')), false)
  assert.equal(isLongTerm(at('2025-06-01T10:00:00'), at('2026-06-02T10:00:00')), true)
  assert.equal(financialYear(at('2026-03-31T23:00:00')), '2025-26')
  assert.equal(financialYear(at('2026-04-01T00:30:00')), '2026-27')
  // A short-term loss reduces long-term gain. Here it wipes out the taxable part above the exemption.
  const r = keep([
    { symbol: 'L.NS', side: 'BUY', qty: 1000, price: 100, time: at('2024-05-01T10:00:00') },
    { symbol: 'L.NS', side: 'SELL', qty: 1000, price: 260, time: at('2026-05-01T10:00:00') },
    { symbol: 'S.NS', side: 'BUY', qty: 1000, price: 100, time: at('2026-05-02T10:00:00') },
    { symbol: 'S.NS', side: 'SELL', qty: 1000, price: 50, time: at('2026-05-20T10:00:00') },
  ])
  assert.equal(line(r, 'ltcg'), 0)
  assert.equal(line(r, 'stcg'), 0)
  // An intraday loss is never set off against capital gains.
  const mixed = keep([
    { symbol: 'X.NS', side: 'BUY', qty: 100, price: 100, time: at('2026-06-01T10:00:00') },
    { symbol: 'X.NS', side: 'SELL', qty: 100, price: 90, time: at('2026-06-01T11:00:00') },
    { symbol: 'Y.NS', side: 'BUY', qty: 100, price: 100, time: at('2026-05-01T10:00:00') },
    { symbol: 'Y.NS', side: 'SELL', qty: 100, price: 120, time: at('2026-07-01T10:00:00') },
  ])
  assert.ok(line(mixed, 'stcg') > 0)
  assert.ok(mixed.unusedLoss > 1000)
})

test('first in, first out: a sale splits across lots, and unsold buys are left out', () => {
  const r = keep([
    { symbol: 'Z.NS', side: 'BUY', qty: 5, price: 100, time: at('2026-01-05T10:00:00') },
    { symbol: 'Z.NS', side: 'BUY', qty: 5, price: 200, time: at('2026-06-05T10:00:00') },
    { symbol: 'Z.NS', side: 'SELL', qty: 7, price: 300, time: at('2026-06-05T15:00:00') },
  ])
  assert.deepEqual(r.sales.map((s) => [s.bucket, s.qty, s.buy]), [['short', 5, 100], ['intraday', 2, 200]])
  close(r.gross, 5 * 200 + 2 * 100)
})
