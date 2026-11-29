import type { Bar, Quote } from './market.js'
import { latestMarketDay, marketDay } from './marketBars.js'

type Feed = 'iex' | 'sip'
type Auth = { key: string; secret: string; feed: Feed }
type AlpacaBar = { t: string; o: number; h: number; l: number; c: number; v: number }
type Snapshot = { latestTrade?: { p: number; t: string }; dailyBar?: AlpacaBar; prevDailyBar?: AlpacaBar }
type Pending = { symbol: string; ticker: string; resolve: (quote: Quote) => void; reject: (error: Error) => void }

const BASE = 'https://data.alpaca.markets/v2/stocks'
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function alpacaSource(feed: Feed): 'alpaca-iex' | 'alpaca-sip' {
  return feed === 'sip' ? 'alpaca-sip' : 'alpaca-iex'
}

function getMarket(symbol: string) {
  if (/\.(NS|BO)$/.test(symbol) || !/^[A-Z]{1,6}(?:[.-][A-Z])?$/.test(symbol)) return null
  const key = process.env.ALPACA_API_KEY_ID?.trim()
  const secret = process.env.ALPACA_API_SECRET_KEY?.trim()
  if (!key && !secret) return null
  if (!key || !secret) throw new Error('Alpaca requires both an API key ID and secret.')
  const feed = process.env.ALPACA_DATA_FEED?.trim() || 'iex'
  if (feed !== 'iex' && feed !== 'sip') throw new Error('ALPACA_DATA_FEED must be iex or sip.')
  return { auth: { key, secret, feed } satisfies Auth, ticker: symbol.replace('-', '.') }
}

async function get<T>(path: string, params: URLSearchParams, auth: Auth): Promise<T> {
  params.set('feed', auth.feed)
  const response = await fetch(`${BASE}${path}?${params}`, {
    headers: { Accept: 'application/json', 'APCA-API-KEY-ID': auth.key, 'APCA-API-SECRET-KEY': auth.secret },
    signal: AbortSignal.timeout(6_000), redirect: 'error',
  })
  if (!response.ok) throw new Error(`Alpaca market data returned HTTP ${response.status}.`)
  return response.json() as Promise<T>
}

function regularMarketTime(time: number) {
  const parts = eastern.formatToParts(time * 1000)
  const weekday = parts.find(({ type }) => type === 'weekday')?.value
  const hour = Number(parts.find(({ type }) => type === 'hour')?.value)
  const minute = Number(parts.find(({ type }) => type === 'minute')?.value)
  const timeOfDay = hour * 60 + minute
  return weekday !== 'Sat' && weekday !== 'Sun' && timeOfDay >= 570 && timeOfDay < 960
}

function toQuote(symbol: string, snapshot: Snapshot | undefined, feed: Feed): Quote {
  const trade = snapshot?.latestTrade
  const daily = snapshot?.dailyBar
  const price = trade?.p ?? daily?.c
  const time = Date.parse(trade?.t ?? daily?.t ?? '') / 1000
  if (!price || !Number.isFinite(price) || price <= 0 || !Number.isFinite(time)) {
    throw new Error(`Alpaca quote unavailable for ${symbol}.`)
  }
  const prior = snapshot?.prevDailyBar?.c
  const prevClose = prior && prior > 0 && Number.isFinite(prior) ? prior : price
  const change = price - prevClose
  const now = Math.floor(Date.now() / 1000)
  const marketOpen = regularMarketTime(now) && regularMarketTime(time)
    && marketDay(now, 'US') === marketDay(time, 'US') && now - time <= 600 && time <= now + 60
  return {
    symbol, name: symbol, exchange: 'US', currency: 'USD', type: 'EQUITY', source: alpacaSource(feed),
    price, prevClose, change, changePct: 100 * change / prevClose, time,
    marketOpen: process.env.MONIFY_FORCE_OPEN === '1' || marketOpen,
    open: daily?.o ?? null, dayHigh: daily?.h ?? null, dayLow: daily?.l ?? null,
    volume: daily?.v ?? null, high52: null, low52: null,
  }
}

const pending: Pending[] = []
let flushing = false

function schedule(auth: Auth) {
  if (flushing) return
  flushing = true
  setTimeout(() => void flush(auth), 25)
}

async function flush(auth: Auth) {
  const batch = pending.splice(0, 50)
  try {
    const params = new URLSearchParams({ symbols: [...new Set(batch.map((item) => item.ticker))].join(',') })
    const snapshots = await get<Record<string, Snapshot>>('/snapshots', params, auth)
    for (const item of batch) {
      try { item.resolve(toQuote(item.symbol, snapshots[item.ticker], auth.feed)) }
      catch (error) { item.reject(error as Error) }
    }
  } catch (error) {
    for (const item of batch) item.reject(error as Error)
  } finally {
    flushing = false
    if (pending.length) schedule(auth)
  }
}

export function alpacaQuote(symbol: string): Promise<Quote> | null {
  const market = getMarket(symbol)
  if (!market) return null
  if (pending.length >= 200) return Promise.reject(new Error('Alpaca is busy. Retry shortly.'))
  return new Promise((resolve, reject) => {
    pending.push({ symbol, ticker: market.ticker, resolve, reject })
    schedule(market.auth)
  })
}

const RANGES: Record<string, [number, string]> = {
  '1D': [10, '5Min'], '1W': [7, '15Min'], '1M': [30, '1Day'],
  '6M': [183, '1Day'], '1Y': [365, '1Day'], '2Y': [731, '1Day'], '5Y': [1_827, '1Week'],
}

export async function alpacaChart(symbol: string, range: string) {
  const market = getMarket(symbol)
  if (!market) return null
  const [days, timeframe] = RANGES[range] ?? RANGES['6M']
  const params = new URLSearchParams({
    timeframe, start: new Date(Date.now() - days * 86_400_000).toISOString(),
    limit: '10000', adjustment: 'split',
  })
  const response = await get<{ bars: AlpacaBar[] | null }>(`/${encodeURIComponent(market.ticker)}/bars`, params, market.auth)
  const bars: Bar[] = (response.bars ?? []).flatMap(({ t, o, h, l, c, v }) => {
    const time = Date.parse(t) / 1000
    if (![time, o, h, l, c].every(Number.isFinite)) return []
    if ((range === '1D' || range === '1W') && !regularMarketTime(time)) return []
    return [{ time, open: o, high: h, low: l, close: c, volume: v }]
  }).sort((a, b) => a.time - b.time)
  return { bars: range === '1D' ? latestMarketDay(bars, 'US') : bars, source: alpacaSource(market.auth.feed) }
}
