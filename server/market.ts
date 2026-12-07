// Live market data from Yahoo Finance's public chart + search endpoints (free, may be delayed ~1-15 min).
// Everything is cached in memory so many users polling the same symbol cost one upstream call.
import { angelIndexChart, angelQuote } from './angelMarket.js'
import { alpacaChart, alpacaQuote } from './alpacaMarket.js'
import { dropPlaceholders } from './marketBars.js'

const UA = { 'User-Agent': 'Mozilla/5.0 (KellyOS)' }
const BASE = 'https://query1.finance.yahoo.com'

export type MarketSource = 'angel-one' | 'yahoo' | 'alpaca-iex' | 'alpaca-sip'

export interface Quote {
  symbol: string
  name: string
  exchange: string
  currency: string
  type: string
  source: MarketSource
  price: number
  prevClose: number
  change: number
  changePct: number
  open: number | null
  dayHigh: number | null
  dayLow: number | null
  high52: number | null
  low52: number | null
  volume: number | null
  marketOpen: boolean
  time: number
}

export interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number }

const cache = new Map<string, { at: number; v: unknown }>()
const inFlight = new Map<string, Promise<unknown>>()
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T
  const pending = inFlight.get(key)
  if (pending) return pending as Promise<T>
  const result = load().then((v) => {
    cache.set(key, { at: Date.now(), v })
    if (cache.size > 2000) cache.delete(cache.keys().next().value!)
    return v
  }).finally(() => { inFlight.delete(key) })
  inFlight.set(key, result)
  return result
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function yfetch(path: string): Promise<any> {
  const r = await fetch(BASE + path, { headers: UA, signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(`market data ${r.status}`)
  return r.json()
}

export const normSymbol = (s: string) => s.trim().toUpperCase().replace(/[^A-Z0-9.^&=-]/g, '').slice(0, 24)

export function quote(symbol: string): Promise<Quote> {
  const sym = normSymbol(symbol)
  return cached(`q:${sym}`, 8000, async () => {
    const angel = await angelQuote(sym)
    if (angel) return angel
    const alpaca = alpacaQuote(sym)
    if (alpaca) return alpaca
    const j = await yfetch(`/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=5m`)
    const res = j?.chart?.result?.[0]
    if (!res) throw new Error(`Unknown symbol ${sym}`)
    const m = res.meta
    const price = m.regularMarketPrice as number
    if (!Number.isFinite(price) || price <= 0) throw new Error(`Quote unavailable for ${sym}`)
    const prev = (m.previousClose ?? m.chartPreviousClose ?? price) as number
    const opens: (number | null)[] = res.indicators?.quote?.[0]?.open ?? []
    const now = Date.now() / 1000
    const reg = m.currentTradingPeriod?.regular
    // Open = inside today's regular session AND the last trade is recent (catches holidays).
    const marketOpen = process.env.MONIFY_FORCE_OPEN === '1' || !!reg && now >= reg.start && now < reg.end && now - (m.regularMarketTime ?? 0) < 20 * 60
    return {
      symbol: sym,
      name: m.longName ?? m.shortName ?? sym,
      exchange: m.fullExchangeName ?? m.exchangeName ?? '',
      currency: m.currency ?? 'USD',
      type: m.instrumentType ?? 'EQUITY',
      source: 'yahoo',
      price,
      prevClose: prev,
      change: price - prev,
      changePct: prev ? ((price - prev) / prev) * 100 : 0,
      open: opens.find((x) => x != null) ?? null,
      dayHigh: m.regularMarketDayHigh ?? null,
      dayLow: m.regularMarketDayLow ?? null,
      high52: m.fiftyTwoWeekHigh ?? null,
      low52: m.fiftyTwoWeekLow ?? null,
      volume: m.regularMarketVolume ?? null,
      marketOpen,
      time: m.regularMarketTime ?? Math.floor(now),
    }
  })
}

export async function quotes(symbols: string[]) {
  const uniq = [...new Set(symbols.map(normSymbol))]
  // Get prices for every symbol, 40 at a time. Leaving any out would give large accounts old prices and stop their orders from filling.
  const found: Quote[] = []
  for (let i = 0; i < uniq.length; i += 40) {
    const out = await Promise.allSettled(uniq.slice(i, i + 40).map(quote))
    found.push(...out.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])))
  }
  return found
}

const RANGES: Record<string, [string, string, number]> = {
  '1D': ['1d', '5m', 15_000],
  '1W': ['5d', '15m', 60_000],
  '1M': ['1mo', '1d', 300_000],
  '6M': ['6mo', '1d', 300_000],
  '1Y': ['1y', '1d', 600_000],
  '2Y': ['2y', '1d', 600_000],
  '5Y': ['5y', '1wk', 3_600_000],
  // Daily bars over five years, for the forecast's 512-day window and its track record.
  '5YD': ['5y', '1d', 3_600_000],
}

export function chart(symbol: string, range: string): Promise<{ bars: Bar[]; source: MarketSource }> {
  const sym = normSymbol(symbol)
  const cacheRange = Object.hasOwn(RANGES, range) ? range : '6M'
  const [r, i, ttl] = RANGES[cacheRange]
  return cached(`c:${sym}:${cacheRange}`, ttl, async () => {
    const angel = await angelIndexChart(sym, cacheRange)
    if (angel) return { bars: angel, source: 'angel-one' }
    const alpaca = await alpacaChart(sym, cacheRange)
    if (alpaca) return alpaca
    const j = await yfetch(`/v8/finance/chart/${encodeURIComponent(sym)}?range=${r}&interval=${i}`)
    const res = j?.chart?.result?.[0]
    if (!res) throw new Error(`Unknown symbol ${sym}`)
    const t: number[] = res.timestamp ?? []
    const qd = res.indicators?.quote?.[0] ?? {}
    const bars: Bar[] = []
    t.forEach((time, k) => {
      const c = qd.close?.[k]
      if (c == null) return
      bars.push({ time, open: qd.open?.[k] ?? c, high: qd.high?.[k] ?? c, low: qd.low?.[k] ?? c, close: c, volume: qd.volume?.[k] ?? 0 })
    })
    return { bars: i === '1d' ? dropPlaceholders(bars) : bars, source: 'yahoo' }
  })
}

const OK_EXCH = new Set(['NSE', 'BSE', 'NASDAQ', 'NYSE', 'NYSEArca', 'NYSE American', 'Nasdaq', 'NasdaqGS', 'NasdaqGM', 'NasdaqCM'])

export function search(qs: string) {
  const term = qs.trim().slice(0, 40)
  if (!term) return Promise.resolve([])
  return cached(`s:${term.toLowerCase()}`, 600_000, async () => {
    const j = await yfetch(`/v1/finance/search?q=${encodeURIComponent(term)}&quotesCount=12&newsCount=0`)
    return ((j?.quotes ?? []) as Record<string, string>[])
      .filter((x) => (x.quoteType === 'EQUITY' || x.quoteType === 'INDEX' || x.quoteType === 'ETF') && OK_EXCH.has(x.exchDisp))
      .map((x) => ({ symbol: x.symbol, name: x.longname ?? x.shortname ?? x.symbol, exchange: x.exchDisp, type: x.quoteType }))
  })
}

export const INDICES = [
  { symbol: '^NSEI', label: 'NIFTY 50' },
  { symbol: '^BSESN', label: 'SENSEX' },
  { symbol: '^NSEBANK', label: 'BANK NIFTY' },
  { symbol: '^GSPC', label: 'S&P 500' },
  { symbol: '^IXIC', label: 'NASDAQ' },
  // Dollar–rupee rate: how many rupees one US dollar buys.
  { symbol: 'INR=X', label: 'USD/INR' },
]
