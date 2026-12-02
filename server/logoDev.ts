import { db } from './db'
import type { Logo, LogoResult } from './logos'
import { quote } from './market'

// Logo.dev API: used only when the free sources have no logo, and only with a secret key (sk_).
// Its rules do not let a server pass on images from its normal image links, but they do let us store and serve images from this API.
// See https://www.logo.dev/docs/platform/fair-use and https://www.logo.dev/docs/platform/self-hosting.
// Each logo costs 2 credits, and the free plan had 500 a month (checked 1 December 2026), so results are saved in the database.

const DAY = 86_400_000
const KEEP_LOGO = 90 * DAY
const KEEP_MISS = 30 * DAY
/** Stays below the free plan's limit of about 250 logos a month. Every saved result counts, even if Logo.dev did not charge for it. */
export const MAX_LOOKUPS = 240
const MAX_BYTES = 200_000
/** A page waits this long at most. A slower lookup continues in the background. */
const MAX_WAIT = 4000

const inFlight = new Map<string, Promise<LogoResult>>()
let line: Promise<unknown> = Promise.resolve()
let pausedUntil = 0

type Saved = { mime: Logo['type'] | null; image: string | null; checked_at: string | Date }

const toLogo = (saved?: Saved): Logo | null => {
  if (!saved?.image || !saved.mime) return null
  return { type: saved.mime, body: new Uint8Array(Buffer.from(saved.image, 'base64')).buffer }
}

async function save(symbol: string, logo: Logo | null): Promise<LogoResult> {
  await db(`INSERT INTO company_logos (symbol, mime, image, checked_at) VALUES ($1, $2, $3, now())
            ON CONFLICT (symbol) DO UPDATE SET mime = EXCLUDED.mime, image = EXCLUDED.image, checked_at = now()`,
  [symbol, logo?.type ?? null, logo ? Buffer.from(logo.body).toString('base64') : null])
  return { logo, settled: true }
}

function pause(status: number, response: Response) {
  const seconds = Number(response.headers.get('retry-after') ?? response.headers.get('ratelimit-reset'))
  // A wrong key (401), no credits (402) or a blocked account (403) needs the owner, so wait an hour before trying again.
  const minimum = status === 429 ? 60_000 : 3_600_000
  pausedUntil = Date.now() + Math.max(minimum, Number.isFinite(seconds) ? Math.min(seconds, 86_400) * 1000 : 0)
  console.warn(`[logos] Logo.dev returned ${status}. Trying again after ${new Date(pausedUntil).toISOString()}.`)
}

async function download(link: unknown): Promise<Logo | null> {
  const url = new URL(String(link))
  if (url.protocol !== 'https:' || url.host !== 'img.logo.dev' || !url.pathname.startsWith('/assets/')) throw new Error('Unexpected logo link')
  url.searchParams.set('size', '128')
  url.searchParams.set('format', 'png')
  // This temporary link does not need the key, so do not send it.
  const response = await fetch(url.href, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
  if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim() !== 'image/png'
    || Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) {
    await response.body?.cancel()
    throw new Error('Logo download failed')
  }
  const body = await response.arrayBuffer()
  if (!body.byteLength || body.byteLength > MAX_BYTES) throw new Error('Unexpected logo size')
  return { type: 'image/png', body }
}

async function lookup(symbol: string, key: string): Promise<LogoResult> {
  const [saved] = await db<Saved>('SELECT mime, image, checked_at FROM company_logos WHERE symbol = $1', [symbol])
  const old = toLogo(saved)
  if (saved && Date.now() - new Date(saved.checked_at).getTime() < (old ? KEEP_LOGO : KEEP_MISS)) return { logo: old, settled: true }
  // If a new lookup is not possible, keep showing the saved logo.
  const later: LogoResult = { logo: old, settled: false }
  if (Date.now() < pausedUntil) return later

  // Made-up symbols must not use up the credits.
  const type = await quote(symbol).then((found) => found.type.toUpperCase(), () => null)
  if (type !== 'EQUITY' && type !== 'ETF') return later
  const [used] = await db<{ n: number | string }>(`SELECT count(*) AS n FROM company_logos WHERE checked_at > now() - interval '30 days'`)
  if (Number(used.n) >= MAX_LOOKUPS) return later

  const response = await fetch(`https://api.logo.dev/v2/brands/logo?ticker=${encodeURIComponent(symbol)}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(20_000),
  })
  if (response.status === 200) {
    const { data } = await response.json() as { data?: { url?: unknown } }
    return save(symbol, await download(data?.url))
  }
  await response.body?.cancel()
  // 400 means Logo.dev cannot read the symbol. 404 means it has no logo.
  if (response.status === 400 || response.status === 404) return save(symbol, null)
  if ([401, 402, 403, 429].includes(response.status)) pause(response.status, response)
  // 202 means Logo.dev is still preparing the logo. It does not charge for another try.
  return later
}

export function logoDevLogo(symbol: string, key: string): Promise<LogoResult> {
  let search = inFlight.get(symbol)
  if (!search) {
    // Look up one logo at a time, so the limits hold when a page asks for many logos.
    search = line.then(() => lookup(symbol, key)).catch(() => ({ logo: null, settled: false })).finally(() => { inFlight.delete(symbol) })
    line = search
    inFlight.set(symbol, search)
  }
  let timer: ReturnType<typeof setTimeout>
  const slow = new Promise<LogoResult>((done) => { timer = setTimeout(() => done({ logo: null, settled: false }), MAX_WAIT) })
  return Promise.race([search, slow]).finally(() => clearTimeout(timer))
}
