// USD/INR daily reference rates for the chart forecast: the European Central Bank's reference rates,
// read through Frankfurter (https://frankfurter.dev, no key). We ask for the ECB series only, not
// Frankfurter's blended rate, so every point is one official publication on one weekday chronology.
// The ECB publishes no USD/INR rate itself: Frankfurter derives it from the ECB's EUR/INR and EUR/USD,
// both fixed at about 14:15 CET. It is a reference rate, not a traded quote.

export interface FxPoint { day: string; close: number }
export interface FxSeries {
  symbol: 'INR=X'; unit: 'INR per USD'; source: string; provider: 'ecb'
  asOf: string; fetchedAt: number; stale: boolean; points: FxPoint[]
}

const URL_BASE = 'https://api.frankfurter.dev/v2/rates'
export const SOURCE = 'ECB euro reference rates via Frankfurter (USD/INR cross rate)'
const YEARS = 4 // about 1,000 weekdays: enough for the model's 628-day need at 21 steps
const FRESH_MS = 6 * 60 * 60 * 1000

/** Turns Frankfurter's reply into clean weekday points: valid dates and rates, no duplicates, oldest first. */
export function parseRates(json: unknown): FxPoint[] {
  if (!Array.isArray(json)) throw new Error('The reference-rate service sent an unexpected reply.')
  const byDay = new Map<string, number>()
  for (const row of json as { date?: unknown; base?: unknown; quote?: unknown; rate?: unknown }[]) {
    if (row?.base !== 'USD' || row?.quote !== 'INR') continue
    const day = typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : null
    const rate = typeof row.rate === 'number' && Number.isFinite(row.rate) && row.rate > 0 ? row.rate : null
    if (!day || rate === null) continue
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
    if (weekday === 0 || weekday === 6) continue // FX reference rates are weekday publications
    if (!byDay.has(day)) byDay.set(day, rate)
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([day, close]) => ({ day, close }))
}

let cache: FxSeries | null = null
let pending: Promise<FxSeries> | null = null

async function download(fetcher: typeof fetch): Promise<FxSeries> {
  const from = new Date(Date.now() - YEARS * 365.25 * 864e5).toISOString().slice(0, 10)
  const res = await fetcher(`${URL_BASE}?from=${from}&base=usd&quotes=inr&providers=ecb`, {
    headers: { Accept: 'application/json', 'User-Agent': 'KellyOS (paper-trading practice app)' },
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new Error(`The reference-rate service answered ${res.status}.`)
  const points = parseRates(await res.json())
  if (points.length < 30) throw new Error('The reference-rate service sent too little history.')
  return {
    symbol: 'INR=X', unit: 'INR per USD', source: SOURCE, provider: 'ecb',
    asOf: points[points.length - 1].day, fetchedAt: Date.now(), stale: false, points,
  }
}

/** The cached series, refreshed every six hours. If a refresh fails, the last good copy is returned marked stale. */
export async function usdInrReference(fetcher: typeof fetch = fetch): Promise<FxSeries> {
  if (cache && Date.now() - cache.fetchedAt < FRESH_MS) return cache
  pending ??= download(fetcher)
    .then((fresh) => (cache = fresh))
    .catch((e) => {
      if (cache) return { ...cache, stale: true }
      throw e
    })
    .finally(() => { pending = null })
  return pending
}

/** For tests only. */
export function resetFxCache() { cache = null; pending = null }
