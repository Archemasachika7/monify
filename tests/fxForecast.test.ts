import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRates, resetFxCache, usdInrReference } from '../server/fxReference'
import { ForecastFail, cacheKey, chartForecast, clearForecastCache, hostedChartForecast, priceFormat, sameSeries, seriesFingerprint, seriesLoader, type HostedFetch } from '../src/lib/chartForecast'
import { daysNeeded, HORIZON, type Predict } from '../src/lib/forecast'
import type { FxSeries } from '../src/lib/api'

test('reference rates: weekdays only, valid, no duplicates, oldest first', () => {
  const points = parseRates([
    { date: '2026-12-04', base: 'USD', quote: 'INR', rate: 92.83 }, // Friday
    { date: '2026-12-05', base: 'USD', quote: 'INR', rate: 92.83 }, // Saturday: dropped
    { date: '2026-12-07', base: 'USD', quote: 'INR', rate: 92.76 },
    { date: '2026-12-07', base: 'USD', quote: 'INR', rate: 99 }, // duplicate: first kept
    { date: '2026-12-03', base: 'USD', quote: 'INR', rate: 92.97 },
    { date: '2026-12-02', base: 'USD', quote: 'INR', rate: -1 }, // invalid
    { date: '2026-12-01', base: 'USD', quote: 'EUR', rate: 0.9 }, // other pair
    { date: 'nope', base: 'USD', quote: 'INR', rate: 92 },
  ])
  assert.deepEqual(points, [
    { day: '2026-12-03', close: 92.97 }, { day: '2026-12-04', close: 92.83 }, { day: '2026-12-07', close: 92.76 },
  ])
  assert.throws(() => parseRates({ error: 'x' }))
})

test('reference rates: asks for the ECB series and serves the last good copy, marked stale, when a refresh fails', async () => {
  resetFxCache()
  const rows = Array.from({ length: 60 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 8, 1) + i * 864e5).toISOString().slice(0, 10)
    return { date: d, base: 'USD', quote: 'INR', rate: 90 + i / 100 }
  })
  let asked = ''
  const ok = (async (url: string) => { asked = url; return new Response(JSON.stringify(rows)) }) as unknown as typeof fetch
  const first = await usdInrReference(ok)
  assert.match(asked, /providers=ecb/)
  assert.match(asked, /base=usd&quotes=inr/)
  assert.equal(first.stale, false)
  assert.ok(first.points.every((p) => ![0, 6].includes(new Date(`${p.day}T00:00:00Z`).getUTCDay())))
  // Force a refresh by ageing the cache, then fail it.
  first.fetchedAt = 0
  const down = (async () => new Response('down', { status: 503 })) as unknown as typeof fetch
  const again = await usdInrReference(down)
  assert.equal(again.stale, true)
  assert.equal(again.asOf, first.asOf)
  resetFxCache()
  await assert.rejects(usdInrReference(down))
})

function series(n: number): FxSeries {
  const points = Array.from({ length: n }, (_, i) => ({ day: new Date(Date.UTC(2023, 0, 2) + i * 864e5).toISOString().slice(0, 10), close: 80 + Math.sin(i / 9) + i / 200 }))
  return { symbol: 'INR=X', unit: 'INR per USD', source: 'test', provider: 'ecb', asOf: points[n - 1].day, fetchedAt: 0, stale: false, points }
}
// A fake model: "the last value, rising 0.1% a day".
const drift: Predict = async (window) => Array.from({ length: HORIZON }, (_, h) => window[window.length - 1] * (1 + 0.001 * (h + 1)))

test('chart forecast: 5 and 21 steps start from the last observation and are cached by key', async () => {
  clearForecastCache()
  const s = series(daysNeeded(21))
  let loads = 0
  const predict = async () => { loads++; return drift }
  for (const [h, steps] of [['1w', 5], ['1m', 21]] as const) {
    const r = await chartForecast(s, h, predict)
    assert.equal(r.steps, steps)
    assert.equal(r.days.length, steps)
    assert.equal(r.middle.length, steps)
    assert.deepEqual(r.from, s.points[s.points.length - 1])
    assert.ok(r.days[0] > r.from.day)
    assert.ok(r.days.every((d) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())))
    assert.equal(r.key, cacheKey('INR=X', 'ecb', steps, r.from.day, seriesFingerprint(s.points)))
    assert.ok(r.low && r.high && r.low.every((v, i) => v <= r.middle[i] && r.middle[i] <= r.high![i]))
  }
  await chartForecast(s, '1w', predict)
  assert.equal(loads, 2) // the second 1-week request came from the cache
})

test('chart forecast: too little history and a broken model give the right kind of failure', async () => {
  clearForecastCache()
  await assert.rejects(chartForecast(series(daysNeeded(5) - 1), '1w', async () => drift), (e) => e instanceof ForecastFail && e.kind === 'history')
  await assert.rejects(chartForecast(series(daysNeeded(5)), '1w', async () => { throw new Error('offline') }), (e) => e instanceof ForecastFail && e.kind === 'connection')
  const broken: Predict = async () => Array(HORIZON).fill(Number.NaN)
  await assert.rejects(chartForecast(series(daysNeeded(5)), '1w', async () => broken), (e) => e instanceof ForecastFail && e.kind === 'model')
})

test('open tab: the daily series is fetched once, rechecked after it expires, and a newer observation is picked up', async () => {
  let clock = 0, calls = 0
  let next = series(700)
  let release!: () => void
  const gate = new Promise<void>((done) => { release = done })
  const loader = seriesLoader(async () => { calls++; if (calls === 1) await gate; return next }, 1000, () => clock)
  // Two loads during a slow first request share one request.
  const a = loader.load(), b = loader.load()
  release()
  assert.equal(await a, await b)
  assert.equal(calls, 1)
  // Still fresh: no request.
  clock = 500
  await loader.load()
  assert.equal(calls, 1)
  // Expired: asks again and gets a series with one more observation.
  const longer = series(701)
  next = longer
  clock = 1500
  const fresh = await loader.load()
  assert.equal(calls, 2)
  assert.equal(fresh.asOf, longer.asOf)
  assert.equal(sameSeries(fresh, series(700)), false)
  // A forecast made from it starts at the new last observation.
  clearForecastCache()
  const r = await chartForecast(fresh, '1w', async () => drift)
  assert.equal(r.from.day, longer.asOf)
})

test('revised rates on the same date: the series counts as changed and the forecast is made again from the new value', async () => {
  clearForecastCache()
  const revise = (s: FxSeries, index: number, close: number): FxSeries =>
    ({ ...s, points: s.points.map((p, i) => (i === index ? { ...p, close } : p)) })
  const base = series(daysNeeded(5))
  const last = base.points.length - 1
  const original = revise(base, last, 90)
  const revisedLast = revise(base, last, 91) // same last date, new closing rate
  assert.equal(revisedLast.asOf, original.asOf)
  assert.equal(sameSeries(original, revisedLast), false)

  let loads = 0
  const predict = async () => { loads++; return drift }
  const first = await chartForecast(original, '1w', predict)
  assert.equal(first.from.close, 90)
  const second = await chartForecast(revisedLast, '1w', predict)
  assert.equal(second.from.day, first.from.day)
  assert.equal(second.from.close, 91)
  assert.equal(second.middle[0], 91 * 1.001) // the fake model drifts from the new last value
  assert.notEqual(second.key, first.key)
  assert.equal(loads, 2)

  // A revision to an earlier day also counts; an identical copy still reuses the cache.
  const revisedEarlier = revise(original, last - 3, original.points[last - 3].close + 0.5)
  assert.equal(sameSeries(original, revisedEarlier), false)
  assert.notEqual((await chartForecast(revisedEarlier, '1w', predict)).key, first.key)
  const copy: FxSeries = { ...original, points: original.points.map((p) => ({ ...p })) }
  assert.equal(sameSeries(original, copy), true)
  assert.equal(await chartForecast(copy, '1w', predict), await chartForecast(original, '1w', predict))
  assert.equal(loads, 3)
})

test('open tab: a failed refresh keeps the old copy, marked stale, and tries again next time', async () => {
  let clock = 0, fail = false
  const loader = seriesLoader(async () => { if (fail) throw new Error('down'); return series(700) }, 1000, () => clock)
  const first = await loader.load()
  fail = true
  clock = 2000
  const kept = await loader.load()
  assert.equal(kept.stale, true)
  assert.equal(kept.asOf, first.asOf)
  fail = false
  const back = await loader.load()
  assert.equal(back.stale, false)
  await assert.rejects(seriesLoader(async () => { throw new Error('down') }).load())
})

// ── Detailed: the server's hosted model ──

test('detailed forecast: maps the server reply, starts from its last close, and is cached', async () => {
  clearForecastCache()
  const s = series(700)
  const steps = 5
  let calls = 0
  const median = Array.from({ length: steps }, (_, i) => 81 + i / 10)
  const reply = { model: 'amazon/chronos-bolt-small', from: { close: 80.5, time: Date.UTC(2024, 11, 6) / 1000 }, median, low: median.map((v) => v - 1), high: median.map((v) => v + 1) }
  const ask: HostedFetch = async (symbol, horizon) => { calls++; assert.equal(symbol, 'INR=X'); assert.equal(horizon, '1w'); return { status: 200, body: reply } }
  const r = await hostedChartForecast(s, '1w', ask)
  assert.equal(r.depth, 'detailed')
  assert.equal(r.model, 'amazon/chronos-bolt-small')
  assert.deepEqual(r.from, { day: '2024-12-06', close: 80.5 })
  assert.equal(r.days.length, steps)
  assert.ok(r.days[0] > r.from.day)
  assert.deepEqual(r.middle, median)
  assert.equal(r.record, null)
  assert.ok(r.key.startsWith('hosted|'))
  await hostedChartForecast(s, '1w', ask)
  assert.equal(calls, 1)
})

test('detailed forecast: no server is a "setup" failure; bad answers and lost connections are told apart', async () => {
  clearForecastCache()
  const s = series(700)
  await assert.rejects(hostedChartForecast(s, '1w', async () => ({ status: 503, body: { setup: false, error: 'off' } })), (e) => e instanceof ForecastFail && e.kind === 'setup')
  await assert.rejects(hostedChartForecast(s, '1w', async () => ({ status: 502, body: { error: 'upstream' } })), (e) => e instanceof ForecastFail && e.kind === 'model' && e.message === 'upstream')
  await assert.rejects(hostedChartForecast(s, '1w', async () => ({ status: 200, body: { median: [1, 2] } })), (e) => e instanceof ForecastFail && e.kind === 'model')
  await assert.rejects(hostedChartForecast(s, '1w', async () => { throw new Error('offline') }), (e) => e instanceof ForecastFail && e.kind === 'connection')
  // A failure is not cached: the next try asks again.
  const ok = await hostedChartForecast(s, '1w', async () => ({ status: 200, body: { model: 'm', median: [81, 81, 81, 81, 81], low: null, high: null } }))
  assert.equal(ok.low, null)
  assert.deepEqual(ok.from, s.points[s.points.length - 1]) // no "from" in the reply: starts at the series' last point
})

test('prices: USD/INR in rupees per dollar, stocks in their own currency', () => {
  assert.equal(priceFormat('INR=X')(83.456), '₹83.46')
  assert.equal(priceFormat('RELIANCE.NS', 'INR')(123456.7), '₹1,23,456.70')
  assert.equal(priceFormat('AAPL', 'USD')(1234.5), '$1,234.50')
})
