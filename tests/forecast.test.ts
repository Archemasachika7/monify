import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CONTEXT, HORIZON, TESTS, beatsFlat, daysNeeded, forecast, quantile, scaled } from '../src/lib/forecast'

const reference = JSON.parse(readFileSync(new URL('../native/engine/models/ttm-reference.json', import.meta.url), 'utf8')) as {
  context: number; horizon: number; cases: Record<string, { input: number[]; output: number[] }>
}

test('the web model file gives PyTorch\'s answers on the reference cases', async () => {
  assert.equal(reference.context, CONTEXT)
  assert.equal(reference.horizon, HORIZON)
  const ort = await import('onnxruntime-web')
  ort.env.wasm.numThreads = 1
  const model = await ort.InferenceSession.create(new Uint8Array(readFileSync(new URL('../public/models/ttm-r2-512-96.onnx', import.meta.url))))
  for (const [name, { input, output }] of Object.entries(reference.cases)) {
    const { last, input: data } = scaled(input)
    const out = await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', data, [1, CONTEXT, 1]) })
    const got = Array.from(out[model.outputNames[0]].data as Float32Array, (v) => v * last)
    got.forEach((g, i) => assert.ok(Math.abs(g / output[i] - 1) < 1e-3, `${name}[${i}]: ${g} vs ${output[i]}`))
  }
})

test('the range comes from past misses and always contains the guess', async () => {
  const closes = Array.from({ length: daysNeeded(20) }, (_, i) => 100 * (1 + 0.002 * i) * (1 + 0.03 * Math.sin(i / 7)))
  // A model that always guesses "no change": its record must equal the flat guess exactly.
  const flat = async (window: number[]) => Array(HORIZON).fill(window[window.length - 1])
  const result = await forecast(closes, 20, flat)
  assert.equal(result.middle.length, 20)
  result.middle.forEach((m, h) => assert.ok(result.low[h] <= m && m <= result.high[h]))
  assert.equal(result.record.tests, TESTS)
  assert.ok(Math.abs(result.record.modelMiss - result.record.flatMiss) < 1e-12)
  assert.equal(beatsFlat(result.record), false)
})

test('short or broken history is refused', async () => {
  await assert.rejects(forecast(Array(300).fill(100), 20, async () => []), /needs/)
  assert.throws(() => scaled([...Array(CONTEXT - 1).fill(1), NaN]), /gaps/)
  assert.equal(quantile([1, 2, 3], 0.5), 2)
})

test('forecast dates skip weekends', async () => {
  const { nextWeekdays } = await import('../src/lib/forecast')
  assert.deepEqual(nextWeekdays('2026-12-04', 3), ['2026-12-07', '2026-12-08', '2026-12-09'])
})
