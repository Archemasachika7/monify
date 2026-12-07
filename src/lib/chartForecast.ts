// "Show forecast" on the main chart (first USD/INR only). Reuses the Desk's in-browser model
// (src/lib/forecast.ts): the range comes from the model's own past misses on this series.
import { daysNeeded, forecast, nextWeekdays, type Forecast, type Predict } from './forecast'
import type { FxSeries } from './api'

export const MODEL_VERSION = 'granite-ttm-r2-512-96'
export const HORIZONS = { '1w': 5, '1m': 21 } as const
export type Horizon = keyof typeof HORIZONS
/** Symbols that have a matching daily reference series. Start with USD/INR only. */
export const FORECAST_SYMBOLS = new Set(['INR=X'])

export type FailKind = 'history' | 'model' | 'connection'
export class ForecastFail extends Error {
  readonly kind: FailKind
  constructor(kind: FailKind, message: string) { super(message); this.kind = kind }
}

export interface ChartForecast {
  key: string; horizon: Horizon; steps: number
  from: { day: string; close: number }
  days: string[]; middle: number[]; low: number[] | null; high: number[] | null
  record: Forecast['record']
}

/**
 * A short fingerprint of every date and rate in the series (FNV-1a). The source can revise a rate it already
 * published, on the last date or an earlier one; the fingerprint changes with it, so a revised input never
 * reuses the forecast made from the old values.
 */
export function seriesFingerprint(points: FxSeries['points']) {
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
export function chartForecast(series: FxSeries, horizon: Horizon, predict: () => Promise<Predict>): Promise<ChartForecast> {
  const steps = HORIZONS[horizon]
  const last = series.points[series.points.length - 1]
  if (!last) return Promise.reject(new ForecastFail('history', 'There is no USD/INR history to start from.'))
  const key = cacheKey(series.symbol, series.provider, steps, last.day, seriesFingerprint(series.points))
  let job = results.get(key)
  if (!job) {
    job = (async () => {
      const closes = series.points.map((point) => point.close)
      if (closes.length < daysNeeded(steps)) {
        throw new ForecastFail('history', `This forecast needs ${daysNeeded(steps)} daily rates; the source has ${closes.length}.`)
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
        key, horizon, steps, from: last, days: nextWeekdays(last.day, steps), middle: made.middle,
        low: range ? made.low : null, high: range ? made.high : null, record: made.record,
      }
    })()
    results.set(key, job)
    job.catch(() => results.delete(key)) // a failure can be retried
  }
  return job
}

/** For tests only. */
export function clearForecastCache() { results.clear() }

/** How long an open tab trusts its copy of the daily rates before asking the server again. */
export const SERIES_MAX_AGE_MS = 15 * 60 * 1000

/** True when two copies of the series hold the same dates and rates, so the chart and forecast need not change. */
export const sameSeries = (a: FxSeries, b: FxSeries) =>
  a.asOf === b.asOf && a.stale === b.stale && seriesFingerprint(a.points) === seriesFingerprint(b.points)

/**
 * Holds the daily series for a long-lived tab. A copy older than `maxAge`, or one the server marked stale,
 * is fetched again on the next load. Only one request runs at a time. If a refresh fails, the old copy is
 * returned marked stale (and is tried again next time); with no copy at all, the error is passed on.
 */
export function seriesLoader(fetcher: () => Promise<FxSeries>, maxAge = SERIES_MAX_AGE_MS, now = () => Date.now()) {
  let held: FxSeries | null = null
  let at = 0
  let job: Promise<FxSeries> | null = null
  return {
    load(): Promise<FxSeries> {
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

/** "8 Dec 2026", read as UTC so the date never shifts with the viewer's time zone. */
export const dayLabel = (day: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
