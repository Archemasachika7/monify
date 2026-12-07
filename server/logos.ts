import { logoDevLogo } from './logoDev'
import { NSE_LOGOS } from './nseLogos'

// Company logos. This server fetches them, so a visitor's browser never contacts the logo sites, which see only a stock symbol.
// LogoAPI.sh allows showing and caching its logos, but not bulk copying (https://logoapi.sh/terms). Only fetch a logo when it is needed.
// If neither source has a logo and LOGO_DEV_SECRET_KEY is set, logoDev.ts tries the Logo.dev API.
// NSE_LOGOS adds files that Wikimedia Commons marks as public domain or CC0. Logos are still their owners' trademarks.

export interface Logo { type: 'image/png' | 'image/jpeg'; body: ArrayBuffer }
/** settled is false if a source could not be reached, so the app should try again later. */
export interface LogoResult { logo: Logo | null; settled: boolean }

const DAY = 86_400_000
const RETRY = 5 * 60_000
const MAX_BYTES = 200_000
const MAX_CACHED = 400
const MAX_PER_MINUTE = 120

const cache = new Map<string, { until: number; result: LogoResult }>()
const inFlight = new Map<string, Promise<LogoResult>>()
const pausedUntil = new Map<string, number>()
let minute = { start: 0, count: 0 }

/**
 * Logos that could not be confirmed, so the app shows initials instead. This also stops saved copies from being used.
 * Berkshire Hathaway Inc.: Logo.dev gave a white "BH" on blue, but the official home page had no logo or site icon (checked 1 December 2026).
 */
const UNCONFIRMED = new Set(['BRK-A', 'BRK-B', 'BRK.A', 'BRK.B'])

/** Where to look for a logo, in order. Indices, currencies, futures and crypto have no company logo. */
export function logoSources(symbol: string): string[] {
  if (UNCONFIRMED.has(symbol)) return []
  const india = /^([A-Z0-9&-]{1,20})\.(NS|BO)$/.exec(symbol)
  const ticker = (name: string, options: string) => `https://logoapi.sh/ticker/${encodeURIComponent(name)}.png?shape=square${options}`
  if (india) {
    const name = india[1]
    // BSE also uses number codes, which do not match an NSE symbol.
    if (/^\d+$/.test(name)) return []
    // For Indian symbols, turn off the service's own backup pictures.
    return [ticker(`${name}.NS`, '&fallback=none'), ...(Object.hasOwn(NSE_LOGOS, name) ? [NSE_LOGOS[name]] : [])]
  }
  if (!/^[A-Z][A-Z0-9.-]{0,11}$/.test(symbol) || /-(USD|USDT|INR|EUR)$/.test(symbol)) return []
  return [ticker(symbol, '')]
}

/** BSE number codes have no free source, but Logo.dev may know them. */
const canUseLogoDev = (symbol: string) => logoSources(symbol).length > 0 || /^\d{6}\.BO$/.test(symbol)

function mayFetch(host: string, now: number) {
  if ((pausedUntil.get(host) ?? 0) > now) return false
  if (now - minute.start >= 60_000) minute = { start: now, count: 0 }
  return ++minute.count <= MAX_PER_MINUTE
}

/** Returns null if this source has no logo. Throws if the source could not be reached. */
async function load(url: string): Promise<Logo | null> {
  const { host } = new URL(url)
  if (!mayFetch(host, Date.now())) throw new Error('Logo source paused')
  const response = await fetch(url, {
    headers: { 'User-Agent': 'stock-logo-viewer/1.0', Accept: 'image/png,image/jpeg' },
    redirect: 'error', signal: AbortSignal.timeout(6000),
  })
  if (response.status === 404) { await response.body?.cancel(); return null }
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 429) {
      const seconds = Number(response.headers.get('retry-after'))
      pausedUntil.set(host, Date.now() + Math.max(RETRY, Number.isFinite(seconds) ? seconds * 1000 : 0))
    }
    throw new Error(`Logo source returned ${response.status}`)
  }
  const type = response.headers.get('content-type')?.split(';')[0].trim()
  // "tile" is a made-up picture of the name. KellyOS's own initials are clearer.
  const usable = (type === 'image/png' || type === 'image/jpeg') && response.headers.get('x-logo-fallback') !== 'tile'
    && Number(response.headers.get('content-length') ?? 0) <= MAX_BYTES
  if (!usable) { await response.body?.cancel(); return null }
  const body = await response.arrayBuffer()
  return body.byteLength > 0 && body.byteLength <= MAX_BYTES ? { type, body } : null
}

async function find(symbol: string): Promise<LogoResult> {
  let settled = true
  for (const url of logoSources(symbol)) {
    try {
      const logo = await load(url)
      if (logo) return { logo, settled: true }
    } catch { settled = false }
  }
  // Do not use paid credits just because a free source is down.
  const key = process.env.LOGO_DEV_SECRET_KEY?.trim()
  if (settled && key && canUseLogoDev(symbol)) return logoDevLogo(symbol, key)
  return { logo: null, settled }
}

export function companyLogo(symbol: string): Promise<LogoResult> {
  const hit = cache.get(symbol)
  if (hit && hit.until > Date.now()) return Promise.resolve(hit.result)
  const pending = inFlight.get(symbol)
  if (pending) return pending
  const search = find(symbol).then((result) => {
    cache.delete(symbol)
    cache.set(symbol, { until: Date.now() + (result.logo ? 7 * DAY : result.settled ? DAY : RETRY), result })
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!)
    return result
  }).finally(() => { inFlight.delete(symbol) })
  inFlight.set(symbol, search)
  return search
}
