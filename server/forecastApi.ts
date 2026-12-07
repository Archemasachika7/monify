// SIMULATED FORECAST through a hosted time-series model (for example Chronos-Bolt on a Hugging Face
// Inference Endpoint; tools/forecast/handler.py is a handler for one). Off unless MONIFY_FORECAST_URL and
// MONIFY_FORECAST_KEY are set. Only public closing prices are sent: never an account, order or user detail.
// The answer is checked before it is shown, and nothing is made up when the model is missing or wrong.
//
// Request sent to the model:  { inputs: number[] (closes, oldest first), parameters: { prediction_length, quantile_levels: [0.1, 0.5, 0.9] } }
// Answer it must send back:   { median: number[] } and optionally low and high (10% and 90%), each prediction_length long.
//                             { quantiles: { "0.1": [], "0.5": [], "0.9": [] } } is accepted too.

export const HORIZONS = { '1w': 5, '1m': 21 } as const
export type Horizon = keyof typeof HORIZONS
export const CONTEXT = 512
const MIN_HISTORY = 120

export function forecastConfig(env: Record<string, string | undefined> = process.env) {
  const url = env.MONIFY_FORECAST_URL?.trim(), key = env.MONIFY_FORECAST_KEY?.trim()
  if (!url || !key || !/^https:\/\//.test(url)) return null
  return { url, key, model: env.MONIFY_FORECAST_MODEL?.trim() || 'hosted time-series model' }
}

export class ForecastError extends Error {
  status: 400 | 502 | 503
  constructor(message: string, status: 400 | 502 | 503) { super(message); this.status = status }
}

export interface ForecastReply {
  symbol: string; horizon: Horizon; steps: number; model: string
  from: { close: number; time: number }
  median: number[]; low: number[] | null; high: number[] | null
  simulated: true; note: string
}

const finite = (a: unknown, n: number): a is number[] =>
  Array.isArray(a) && a.length === n && a.every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)

/** Reads the model's answer. Throws instead of guessing when it is not the expected shape. */
export function readAnswer(j: unknown, steps: number) {
  const o = (j ?? {}) as Record<string, unknown>
  const q = (o.quantiles ?? {}) as Record<string, unknown>
  const median = o.median ?? q['0.5'], low = o.low ?? q['0.1'] ?? null, high = o.high ?? q['0.9'] ?? null
  if (!finite(median, steps)) throw new ForecastError('The forecast model sent an answer KellyOS could not use, so nothing is shown.', 502)
  const band = finite(low, steps) && finite(high, steps) && low.every((l, i) => l <= median[i] && median[i] <= high[i])
  return { median, low: band ? low : null, high: band ? high : null }
}

type Bars = { time: number; close: number }[]
const cache = new Map<string, { until: number; reply: ForecastReply }>()

export async function hostedForecast(symbol: string, horizon: string, loadBars: (symbol: string) => Promise<Bars>,
  env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = fetch): Promise<ForecastReply> {
  const cfg = forecastConfig(env)
  if (!cfg) throw new ForecastError('The forecast is not set up on this server yet.', 503)
  if (!Object.hasOwn(HORIZONS, horizon)) throw new ForecastError('Choose 1w or 1m.', 400)
  const h = horizon as Horizon, steps = HORIZONS[h]
  const key = `${symbol}|${h}`
  const hit = cache.get(key)
  if (hit && hit.until > Date.now()) return hit.reply

  const bars = (await loadBars(symbol)).filter((b) => Number.isFinite(b.close) && b.close > 0)
  if (bars.length < MIN_HISTORY) throw new ForecastError(`The forecast needs at least ${MIN_HISTORY} days of prices; this stock has ${bars.length}.`, 400)
  const closes = bars.slice(-CONTEXT).map((b) => b.close)

  let res: Response
  try {
    res = await fetcher(cfg.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ inputs: closes, parameters: { prediction_length: steps, quantile_levels: [0.1, 0.5, 0.9] } }),
      signal: AbortSignal.timeout(25_000),
    })
  } catch {
    throw new ForecastError('The forecast model did not answer. Try again later.', 502)
  }
  if (!res.ok) throw new ForecastError(`The forecast model refused the request (HTTP ${res.status}).`, 502)
  const answer = readAnswer(await res.json().catch(() => null), steps)
  const last = bars[bars.length - 1]
  const reply: ForecastReply = {
    symbol, horizon: h, steps, model: cfg.model, from: { close: last.close, time: last.time }, ...answer, simulated: true,
    note: 'A simulation from a statistical model of past prices. It is not a prediction you can rely on and not investment advice.',
  }
  cache.set(key, { until: Date.now() + 6 * 3600_000, reply })
  if (cache.size > 2000) cache.delete(cache.keys().next().value!)
  return reply
}
