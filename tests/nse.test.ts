import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildOverview, buildSecurity, nseSymbol } from '../server/nseMcp'

test('overview keeps valid rows, sorts sectors and drops bad ones', () => {
  const result = buildOverview({
    wrap: {
      nseTimestamp: '02-Jan-2026 15:30:00', final: true,
      benchmark: { name: 'Nifty 50', last: 100, percChange: -1 },
      keyBenchmarks: [{ name: 'Broken', last: '100', percChange: 1 }, null, 7],
      stocks: { advanced: 10, declined: 5, unchanged: 1 },
    },
    sectors: { indices: { sectoral: [
      { indexName: 'LOW', last: 1, percChange: -2 }, { indexName: 'HIGH', last: 1, percChange: 3 }, { indexName: 'NaN', last: NaN, percChange: 1 },
    ] } },
    turnover: { date: '2026-01-02', stocks: [
      { symbol: 'ABC', close: 10, pct_change: 1, traded_value: 5 }, { symbol: 'ZERO', close: 10, pct_change: 1, traded_value: 0 },
    ] },
  })
  assert.deepEqual(result.indices.map((item) => item.name), ['Nifty 50'])
  assert.deepEqual(result.sectors.map((item) => item.name), ['HIGH', 'LOW'])
  assert.deepEqual(result.turnover.stocks.map((item) => item.symbol), ['ABC'])
  assert.deepEqual(result.breadth, { advanced: 10, declined: 5, unchanged: 1 })
  assert.equal(result.valuation.pe, null)
})

test('missing or malformed sections become empty values, never errors', () => {
  for (const raw of [{}, { wrap: [] as never, sectors: 'x' as never, mood: null as never, turnover: { stocks: 'no' } }]) {
    const result = buildOverview(raw)
    assert.deepEqual([result.indices, result.sectors, result.turnover.stocks], [[], [], []])
    assert.deepEqual([result.breadth, result.vix, result.asOf], [null, null, null])
  }
})

test('a failed corporate-actions request is not shown as "no actions"', () => {
  assert.equal(buildSecurity('ABC', null, null).actions, null)
  assert.equal(buildSecurity('ABC', null, { error: 'busy' }).actions, null)
  assert.deepEqual(buildSecurity('ABC', null, { actions: [] }).actions, [])
})

test('security parsing needs a real quote and sorts newest actions first', () => {
  assert.equal(buildSecurity('ABC', { stock: { lastTradedPrice: 0, preClosePrice: 9 } }, null).quote, null)
  const result = buildSecurity('ABC', { stock: { lastTradedPrice: 10, preClosePrice: 9, perChange: 11.1 } }, { actions: [
    { exDate: '2024-01-01', purpose: 'Bonus 1:1', actionType: 'BONUS', adjustmentFactor: 0.5 },
    { exDate: '2025-01-01', purpose: 'Dividend' }, { purpose: 'No date' },
  ] })
  assert.equal(result.quote?.last, 10)
  assert.deepEqual(result.actions?.map((a) => [a.exDate, a.factor]), [['2025-01-01', 1], ['2024-01-01', 0.5]])
})

test('only NSE stock symbols reach NSE', () => {
  assert.equal(nseSymbol('reliance.ns'), 'RELIANCE')
  assert.equal(nseSymbol('M&M.NS'), 'M&M')
  for (const bad of ['AAPL', '^NSEI', 'X.BO', '', '"}.NS', `${'A'.repeat(21)}.NS`]) assert.equal(nseSymbol(bad), null)
})
