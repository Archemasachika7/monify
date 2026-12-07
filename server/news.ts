// Recent headlines for one stock, from a news service the owner signs up for with their own key.
// Off unless MONIFY_NEWS_KEY is set. Only the headline, source, time and link are kept: no article text.
// Terms: Finnhub's free plan is for personal use only, and Marketaux's terms must be read before any
// public launch. Neither is NSE, and Google News feeds are not used because they are not licensed for reuse.

export type NewsProvider = 'marketaux' | 'finnhub'
export interface Headline { title: string; source: string; at: string; url: string }
export interface NewsReply { symbol: string; provider: NewsProvider; items: Headline[]; note?: string }

export class NewsError extends Error {}

const TTL = 15 * 60_000
const MAX_CACHED = 500
const MAX_ITEMS = 12
const cache = new Map<string, { until: number; reply: NewsReply }>()

export function newsProvider(env = process.env): NewsProvider | null {
  if (!env.MONIFY_NEWS_KEY?.trim()) return null
  return env.MONIFY_NEWS_PROVIDER === 'finnhub' ? 'finnhub' : 'marketaux'
}

/** Only plain web links reach the app, so a feed can never smuggle in a script link. */
function safeUrl(value: unknown) {
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch { return null }
}

const clean = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

function headline(title: unknown, source: unknown, at: Date, url: unknown): Headline | null {
  const link = safeUrl(url)
  const text = clean(title, 300)
  if (!link || !text || Number.isNaN(at.getTime())) return null
  return { title: text, source: clean(source, 80) || 'Unknown source', at: at.toISOString(), url: link }
}

export function parseMarketaux(json: unknown): Headline[] {
  const data = (json as { data?: unknown[] })?.data
  if (!Array.isArray(data)) return []
  return data.flatMap((row) => {
    const r = row as Record<string, unknown>
    const item = headline(r.title, r.source, new Date(String(r.published_at)), r.url)
    return item ? [item] : []
  })
}

export function parseFinnhub(json: unknown): Headline[] {
  if (!Array.isArray(json)) return []
  return json.flatMap((row) => {
    const r = row as Record<string, unknown>
    const item = headline(r.headline, r.source, new Date(Number(r.datetime) * 1000), r.url)
    return item ? [item] : []
  })
}

const day = (d: Date) => d.toISOString().slice(0, 10)

async function ask(provider: NewsProvider, symbol: string, key: string): Promise<NewsReply> {
  const signal = AbortSignal.timeout(10_000)
  if (provider === 'finnhub') {
    // Finnhub's free company news covers North American companies only.
    if (symbol.includes('.')) return { symbol, provider, items: [], note: 'Finnhub\'s free plan has news for US and Canadian companies only.' }
    const to = new Date()
    const from = new Date(to.getTime() - 7 * 86_400_000)
    const url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${day(from)}&to=${day(to)}`
    const res = await fetch(url, { headers: { 'X-Finnhub-Token': key }, signal })
    if (!res.ok) throw new NewsError(`news service answered ${res.status}`)
    return { symbol, provider, items: parseFinnhub(await res.json()) }
  }
  const url = `https://api.marketaux.com/v1/news/all?symbols=${encodeURIComponent(symbol)}&filter_entities=true&language=en&api_token=${encodeURIComponent(key)}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new NewsError(`news service answered ${res.status}`)
  return { symbol, provider, items: parseMarketaux(await res.json()) }
}

/** Headlines for a normalised symbol, newest first, cached for 15 minutes so free limits last the day. */
export async function news(symbol: string, now = Date.now(), env = process.env): Promise<NewsReply> {
  const provider = newsProvider(env)
  if (!provider) throw new NewsError('News is off on this server.')
  if (symbol.startsWith('^')) return { symbol, provider, items: [], note: 'There is no company news for an index.' }
  const key = `${provider}:${symbol}`
  const hit = cache.get(key)
  if (hit && hit.until > now) return hit.reply
  const fresh = await ask(provider, symbol, env.MONIFY_NEWS_KEY!.trim())
  const reply = { ...fresh, items: fresh.items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_ITEMS) }
  if (cache.size >= MAX_CACHED) for (const [k, v] of cache) if (v.until <= now || cache.size >= MAX_CACHED) cache.delete(k)
  cache.set(key, { until: now + TTL, reply })
  return reply
}

export function clearNewsCache() { cache.clear() }
