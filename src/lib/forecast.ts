// MODEL – FORECAST for the web Desk: IBM Granite TinyTimeMixer r2 (512 days in, 96 out; Apache-2.0,
// public/models/NOTICE.txt), run in the browser with onnxruntime-web. The same maths as
// native/engine/src/forecast.rs: the range and record come from the model's own misses on this stock's past.

export const CONTEXT = 512
export const HORIZON = 96
export const TESTS = 20
const TEST_GAP = 5
const MODEL_URL = '/models/ttm-r2-512-96.onnx'

export type Predict = (window: number[]) => Promise<number[]>

export interface Record { tests: number; modelMiss: number; flatMiss: number; direction: number }
export interface Forecast { middle: number[]; low: number[]; high: number[]; record: Record }

export const daysNeeded = (steps: number) => CONTEXT + steps + (TESTS - 1) * TEST_GAP
export const beatsFlat = (record: Record) => record.modelMiss < record.flatMiss

export function quantile(sorted: number[], q: number) {
  const at = q * (sorted.length - 1)
  const below = Math.floor(at), above = Math.ceil(at)
  return sorted[below] + (sorted[above] - sorted[below]) * (at - below)
}

/** Forecast for the `steps` days after `closes`, with a range and record from the same model's past misses. */
export async function forecast(closes: number[], steps: number, predict: Predict): Promise<Forecast> {
  steps = Math.min(HORIZON, Math.max(1, Math.round(steps)))
  if (closes.length < daysNeeded(steps)) throw new Error(`The forecast needs ${daysNeeded(steps)} trading days of history; this stock has ${closes.length}.`)
  const n = closes.length
  const ratios: number[][] = Array.from({ length: steps }, () => [])
  let modelMiss = 0, flatMiss = 0, right = 0
  for (let k = 0; k < TESTS; k++) {
    const end = n - steps - k * TEST_GAP
    const guess = await predict(closes.slice(end - CONTEXT, end))
    const start = closes[end - 1]
    for (let h = 0; h < steps; h++) ratios[h].push(closes[end + h] / guess[h])
    const actual = closes[end + steps - 1], guessed = guess[steps - 1]
    modelMiss += Math.abs(guessed / actual - 1)
    flatMiss += Math.abs(start / actual - 1)
    if (Math.sign(guessed - start) === Math.sign(actual - start)) right++
  }
  const guess = await predict(closes.slice(n - CONTEXT))
  const low: number[] = [], high: number[] = []
  ratios.forEach((ratio, h) => {
    ratio.sort((a, b) => a - b)
    low.push(guess[h] * Math.min(1, quantile(ratio, 0.1)))
    high.push(guess[h] * Math.max(1, quantile(ratio, 0.9)))
  })
  return { middle: guess.slice(0, steps), low, high, record: { tests: TESTS, modelMiss: modelMiss / TESTS, flatMiss: flatMiss / TESTS, direction: right / TESTS } }
}

/** Prices are divided by the last one first, so large prices stay accurate in float32. */
export function scaled(window: number[]) {
  const last = window[window.length - 1]
  if (window.length !== CONTEXT || !(last > 0) || window.some((v) => !Number.isFinite(v))) throw new Error('The price history has gaps the forecast cannot read.')
  return { last, input: Float32Array.from(window, (v) => v / last) }
}

let session: Promise<(window: number[]) => Promise<number[]>> | null = null

/** The browser model runner. onnxruntime-web (about 10 MB of WebAssembly) loads only the first time. */
export function browserPredict(): Promise<Predict> {
  session ??= (async () => {
    const [ort, { default: wasm }] = await Promise.all([
      import('onnxruntime-web/wasm'),
      // Point the runtime at its WebAssembly file explicitly: its own relative lookup breaks once Vite bundles it.
      import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
    ])
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmPaths = { wasm }
    const model = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'] })
    const inputName = model.inputNames[0], outputName = model.outputNames[0]
    return async (window: number[]) => {
      const { last, input } = scaled(window)
      const out = await model.run({ [inputName]: new ort.Tensor('float32', input, [1, CONTEXT, 1]) })
      const values = Array.from(out[outputName].data as Float32Array, (v) => v * last)
      if (values.length !== HORIZON || values.some((v) => !Number.isFinite(v))) throw new Error('The forecast model gave an unusable answer.')
      return values
    }
  })()
  session.catch(() => { session = null })
  return session
}

/** The next `count` weekdays after `day` (YYYY-MM-DD). Market holidays are not known here, so this is approximate. */
export function nextWeekdays(day: string, count: number) {
  const out: string[] = []
  const at = new Date(`${day}T00:00:00Z`)
  while (out.length < count) {
    at.setUTCDate(at.getUTCDate() + 1)
    if (at.getUTCDay() !== 0 && at.getUTCDay() !== 6) out.push(at.toISOString().slice(0, 10))
  }
  return out
}

export const pctText = (value: number) => `${(value * 100).toFixed(1)}%`

/** One line saying how the model did on this series' past, in plain words. */
export function recordText(record: Record, steps: number, subject = 'this stock') {
  const verdict = beatsFlat(record)
    ? 'It missed by less than the guess “the price stays the same”'
    : 'It did no better than the guess “the price stays the same”'
  return `Tested on ${record.tests} past ${steps}-day stretches of ${subject}: average miss ${pctText(record.modelMiss)}, against ${pctText(record.flatMiss)} for “no change”. Direction right ${Math.round(record.direction * 100)}% of the time. ${verdict}.`
}
