// The forecast on the stock page's main chart. Two depths:
// - Quick: the Desk's in-browser model (src/lib/forecast.ts); the range comes from the model's own past misses.
// - Detailed: the server's hosted model (server/forecastApi.ts), with the model's own 10th–90th percentiles.
import { daysNeeded, forecast, nextWeekdays, type Forecast, type Predict } from './forecast'

/** Daily closes for one symbol, oldest first: USD/INR reference rates or a stock's completed daily bars. */
export interface DailySeries { symbol: string; unit: string; source: string; provider: string; asOf: string; fetchedAt: number; stale: boolean; points: { day: string; close: number }[] }

export const MODEL_VERSION = 'granite-ttm-r2-512-96'
export const QUICK_MODEL = 'IBM Granite TinyTimeMixer r2, in your browser'
export const HORIZONS = { '1w': 5, '1m': 21 } as const
export type Horizon = keyof typeof HORIZONS
export type Depth = 'quick' | 'detailed'
export type FailKind = 'history' | 'model' | 'connection' | 'setup'
export class ForecastFail extends Error {
  readonly kind: FailKind
  constructor(kind: FailKind, message: string) { super(message); this.kind = kind }
}

export interface ChartForecast {
  key: string; horizon: Horizon; steps: number; depth: Depth; model: string
  from: { day: string; close: number }
  days: string[]; middle: number[]; low: number[] | null; high: number[] | null
  /** How the model did on past stretches of this series. Only the Quick model measures this. */
  record: Forecast['record'] | null
}

/**
 * A short fingerprint of every date and rate in the series (FNV-1a). The source can revise a rate it already
 * published, on the last date or an earlier one; the fingerprint changes with it, so a revised input never
 * reuses the forecast made from the old values.
 */
export function seriesFingerprint(points: DailySeries['points']) {
  let hash = 0x811c9dc5
  for (const point of points) {
    const text = `${point.day}=${point.close};`
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  }
  return `${points.length}.${(hash >>> 0).toString(36)}`
}

export const cacheKey = (symbol: string, provider: string, steps: number, lastDay: string, fingerprint: string) =>
  `${symbol}|${provider}|${steps}|${MODEL_VERSION}|${lastDay}|${fingerprint}`

const results = new Map<string, Promise<ChartForecast>>()

/** Runs (or reuses) the forecast for one series and horizon. Results are cached by symbol, source, horizon, model and last observation. */
export function chartForecast(series: DailySeries, horizon: Horizon, predict: () => Promise<Predict>): Promise<ChartForecast> {
  const steps = HORIZONS[horizon]
  const last = series.points[series.points.length - 1]
  if (!last) return Promise.reject(new ForecastFail('history', 'There is no price history to start from.'))
  const key = cacheKey(series.symbol, series.provider, steps, last.day, seriesFingerprint(series.points))
  let job = results.get(key)
  if (!job) {
    job = (async () => {
      const closes = series.points.map((point) => point.close)
      if (closes.length < daysNeeded(steps)) {
        throw new ForecastFail('history', `This forecast needs ${daysNeeded(steps)} daily prices; the source has ${closes.length}.`)
      }
      let run: Predict
      try { run = await predict() } catch {
        throw new ForecastFail('connection', 'The forecast model could not be downloaded. Check your connection and try again.')
      }
      let made: Forecast
      try { made = await forecast(closes, steps, run) } catch (e) {
        throw new ForecastFail('model', e instanceof Error ? e.message : 'The forecast model failed.')
      }
      const sane = (values: number[]) => values.length === steps && values.every((v) => Number.isFinite(v) && v > 0)
      if (!sane(made.middle)) throw new ForecastFail('model', 'The forecast model gave an unusable answer.')
      const range = sane(made.low) && sane(made.high)
      return {
        key, horizon, steps, depth: 'quick' as const, model: QUICK_MODEL, from: last, days: nextWeekdays(last.day, steps), middle: made.middle,
        low: range ? made.low : null, high: range ? made.high : null, record: made.record,
      }
    })()
    results.set(key, job)
    job.catch(() => results.delete(key)) // a failure can be retried
  }
  return job
}

/** For tests only. */
export function clearForecastCache() { results.clear(); hosted.clear() }

/** What POST /api/forecast sends back (server/forecastApi.ts). */
export interface HostedReply { model: string; from: { close: number; time: number }; median: number[]; low: number[] | null; high: number[] | null }
export type HostedFetch = (symbol: string, horizon: Horizon) => Promise<{ status: number; body: unknown }>

const hosted = new Map<string, Promise<ChartForecast>>()
const sane = (values: unknown, steps: number): values is number[] =>
  Array.isArray(values) && values.length === steps && values.every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)

/**
 * The Detailed forecast from the server's model. The server reads its own daily closes, so the forecast starts
 * from the last close the server used (the reply's `from`); without one it starts from the series' last observation.
 * Throws ForecastFail('setup') when the server has no model, so the page can fall back to Quick and say so.
 */
export function hostedChartForecast(series: DailySeries, horizon: Horizon, ask: HostedFetch): Promise<ChartForecast> {
  const steps = HORIZONS[horizon]
  const last = series.points[series.points.length - 1]
  if (!last) return Promise.reject(new ForecastFail('history', 'There is no price history to start from.'))
  const key = `hosted|${cacheKey(series.symbol, series.provider, steps, last.day, seriesFingerprint(series.points))}`
  let job = hosted.get(key)
  if (!job) {
    job = (async () => {
      let reply: { status: number; body: unknown }
      try { reply = await ask(series.symbol, horizon) } catch {
        throw new ForecastFail('connection', 'Could not reach the server. Check your connection and try again.')
      }
      const body = (reply.body ?? {}) as Partial<HostedReply> & { error?: string; setup?: boolean }
      if (reply.status === 503 && body.setup === false) throw new ForecastFail('setup', 'This site has no forecast server connected yet.')
      if (reply.status < 200 || reply.status >= 300) throw new ForecastFail('model', typeof body.error === 'string' ? body.error : 'The forecast model could not answer.')
      if (!sane(body.median, steps)) throw new ForecastFail('model', 'The forecast model gave an unusable answer.')
      const range = sane(body.low, steps) && sane(body.high, steps)
      const said = body.from
      const from = said && Number.isFinite(said.close) && said.close > 0 && Number.isFinite(said.time) && said.time > 0
        ? { day: new Date(said.time * 1000).toISOString().slice(0, 10), close: said.close } : last
      return {
        key, horizon, steps, depth: 'detailed' as const, model: typeof body.model === 'string' && body.model ? body.model : 'Hosted model',
        from, days: nextWeekdays(from.day, steps), middle: body.median,
        low: range ? body.low as number[] : null, high: range ? body.high as number[] : null, record: null,
      }
    })()
    hosted.set(key, job)
    job.catch(() => hosted.delete(key))
  }
  return job
}

/** How long an open tab trusts its copy of the daily rates before asking the server again. */
export const SERIES_MAX_AGE_MS = 15 * 60 * 1000

/** True when two copies of the series hold the same dates and rates, so the chart and forecast need not change. */
export const sameSeries = (a: DailySeries, b: DailySeries) =>
  a.asOf === b.asOf && a.stale === b.stale && seriesFingerprint(a.points) === seriesFingerprint(b.points)

/**
 * Holds the daily series for a long-lived tab. A copy older than `maxAge`, or one the server marked stale,
 * is fetched again on the next load. Only one request runs at a time. If a refresh fails, the old copy is
 * returned marked stale (and is tried again next time); with no copy at all, the error is passed on.
 */
export function seriesLoader(fetcher: () => Promise<DailySeries>, maxAge = SERIES_MAX_AGE_MS, now = () => Date.now()) {
  let held: DailySeries | null = null
  let at = 0
  let job: Promise<DailySeries> | null = null
  return {
    load(): Promise<DailySeries> {
      if (held && !held.stale && now() - at < maxAge) return Promise.resolve(held)
      job ??= fetcher()
        .then((fresh) => { held = fresh; at = now(); return fresh })
        .catch((e) => { if (held) return { ...held, stale: true }; throw e })
        .finally(() => { job = null })
      return job
    },
  }
}

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const perUsd = (value: number) => `₹${inr.format(value)}`
const SIGN: Record<string, string> = { INR: '₹', USD: '$' }
/** Prices on the forecast: rupees per dollar for USD/INR, otherwise the stock's own currency. */
export const priceFormat = (symbol: string, currency = 'INR') => symbol === 'INR=X' ? perUsd
  : (value: number) => `${SIGN[currency] ?? ''}${value.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${SIGN[currency] ? '' : ` ${currency}`}`

/** "8 Dec 2026", read as UTC so the date never shifts with the viewer's time zone. */
export const dayLabel = (day: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
