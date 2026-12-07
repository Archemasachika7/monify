import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ForecastError, forecastConfig, hostedForecast, readAnswer } from '../server/forecastApi'

// The hosted forecast never shows numbers it did not get from the model. All prices are made up.
const ENV = { MONIFY_FORECAST_URL: 'https://model.example.test/predict', MONIFY_FORECAST_KEY: 'test-only' }
const bars = async () => Array.from({ length: 600 }, (_, i) => ({ time: 1_700_000_000 + i * 86400, close: 100 + i * 0.1 }))
const reply = (j: unknown, status = 200) => (async () => new Response(JSON.stringify(j), { status })) as unknown as typeof fetch

test('off unless both settings are set, and only over https', () => {
  assert.equal(forecastConfig({}), null)
  assert.equal(forecastConfig({ MONIFY_FORECAST_URL: ENV.MONIFY_FORECAST_URL }), null)
  assert.equal(forecastConfig({ ...ENV, MONIFY_FORECAST_URL: 'http://model.example.test' }), null)
  assert.ok(forecastConfig(ENV))
})

test('not set up: a clear 503 and no numbers', async () => {
  await assert.rejects(hostedForecast('A.NS', '1w', bars, {}), (e: ForecastError) => e.status === 503 && /not set up/.test(e.message))
})

test('sends only closing prices, at most 512, and returns the model’s own numbers', async () => {
  let sent: { inputs: number[]; parameters: { prediction_length: number } } | null = null
  let auth = ''
  const fetcher = (async (_url: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body)); auth = new Headers(init.headers).get('authorization') ?? ''
    return new Response(JSON.stringify({ median: [1, 2, 3, 4, 5], low: [0.5, 1, 2, 3, 4], high: [2, 3, 4, 5, 6] }))
  }) as unknown as typeof fetch
  const r = await hostedForecast('B.NS', '1w', bars, ENV, fetcher)
  assert.equal(sent!.inputs.length, 512)
  assert.equal(sent!.parameters.prediction_length, 5)
  assert.deepEqual(Object.keys(sent!), ['inputs', 'parameters'])
  assert.equal(auth, 'Bearer test-only')
  assert.deepEqual(r.median, [1, 2, 3, 4, 5])
  assert.equal(r.simulated, true)
})

test('a wrong or failed answer is an error, never a made-up forecast', async () => {
  await assert.rejects(hostedForecast('C.NS', '1m', bars, ENV, reply({ median: [1, 2] })), (e: ForecastError) => e.status === 502)
  await assert.rejects(hostedForecast('D.NS', '1m', bars, ENV, reply({ error: 'x' }, 500)), (e: ForecastError) => e.status === 502)
  await assert.rejects(hostedForecast('E.NS', '1m', bars, ENV, reply({ median: Array(21).fill(Number.NaN) })), (e: ForecastError) => e.status === 502)
  await assert.rejects(hostedForecast('F.NS', '2y', bars, ENV, reply({})), (e: ForecastError) => e.status === 400)
})

test('a crossed range is dropped but the median is kept; quantile answers are read too', () => {
  const crossed = readAnswer({ median: [10, 10], low: [11, 9], high: [12, 12] }, 2)
  assert.equal(crossed.low, null)
  const q = readAnswer({ quantiles: { '0.1': [9], '0.5': [10], '0.9': [11] } }, 1)
  assert.deepEqual([q.low, q.median, q.high], [[9], [10], [11]])
})
