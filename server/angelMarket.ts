import { setTimeout as delay } from 'node:timers/promises'
import type { Bar, Quote } from './market.js'
import { latestMarketDay, weeklyIndiaBars } from './marketBars.js'

const BASE = 'https://apiconnect.angelone.in/rest/secure/angelbroking'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MASTER = 'https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json'
type Instrument = { exch_seg: string; symbol: string; token: string; name?: string; type?: 'INDEX' }
type MasterInstrument = Instrument & { expiry: string }
type SearchInstrument = { exchange: string; tradingsymbol: string; symboltoken: string }
type FullQuote = {
  exchange: string; symbolToken: string; ltp: number; close: number; open: number; high: number; low: number
  tradeVolume: number; exchTradeTime: string; exchFeedTime: string; week52High?: number; week52Low?: number
}

// SmartAPI's spot-index tokens differ from the derivative contracts.
const INDEX_INSTRUMENTS: ReadonlyMap<string, Instrument> = new Map([
  ['^NSEI', { exch_seg: 'NSE', symbol: 'NIFTY 50', token: '99926000', type: 'INDEX' }],
  ['^BSESN', { exch_seg: 'BSE', symbol: 'SENSEX', token: '99919000', type: 'INDEX' }],
  ['^NSEBANK', { exch_seg: 'NSE', symbol: 'BANK NIFTY', token: '99926009', type: 'INDEX' }],
])

const INDEX_RANGES: Record<string, { days: number; interval: string }> = {
  '1D': { days: 10, interval: 'FIVE_MINUTE' },
  '1W': { days: 7, interval: 'FIFTEEN_MINUTE' },
  '1M': { days: 30, interval: 'ONE_DAY' },
  '6M': { days: 183, interval: 'ONE_DAY' },
  '1Y': { days: 365, interval: 'ONE_DAY' },
  '2Y': { days: 731, interval: 'ONE_DAY' },
  '5Y': { days: 1_827, interval: 'ONE_DAY' },
}

function credentials() {
  const key = process.env.ANGEL_ONE_API_KEY?.trim()
  const token = process.env.ANGEL_ONE_JWT?.trim().replace(/^Bearer\s+/i, '')
  return key && token ? { key, token } : null
}

type Pending = { symbol: string; resolve: (quote: Quote | null) => void }
let instruments = new Map<string, Instrument>()
let refreshInstrumentsAt = 0
let refreshingInstruments = false
let nextSearch = 0
const resolved = new Map<string, { instrument: Instrument | null; expires: number }>()
let retryAfter = 0
let nextBatch = 0
let batchRunning = false
const pending: Pending[] = []

function quoteTime(value?: string) {
  if (!value) return undefined
  const match = /^(\d{1,2})-([a-z]{3})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/i.exec(value.trim())
  if (match) {
    const [, day, month, year, h, m, s] = match
    const index = MONTHS.indexOf(month.toLowerCase())
    if (index >= 0) return Date.UTC(+year, index, +day, +h, +m, +s) / 1000 - 19_800
  }
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return undefined
  const parsed = Date.parse(value) / 1000
  return Number.isFinite(parsed) ? parsed : undefined
}

async function request<T>(path: string, body: unknown, key: string, token: string, timeout = 3_500) {
  const response = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`,
      'X-PrivateKey': key, 'X-UserType': 'USER', 'X-SourceID': 'WEB',
      'X-ClientLocalIP': process.env.ANGEL_ONE_LOCAL_IP || '127.0.0.1',
      'X-ClientPublicIP': process.env.ANGEL_ONE_PUBLIC_IP || '127.0.0.1',
      'X-MACAddress': process.env.ANGEL_ONE_MAC_ADDRESS || '00:00:00:00:00:00',
    },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout), redirect: 'error',
  })
  if (!response.ok) throw new Error(`SmartAPI response ${response.status}`)
  const result = await response.json() as { status: boolean; data: T }
  if (!result.status) throw new Error('SmartAPI could not serve the quote')
  return result.data
}

function refreshInstruments() {
  if (refreshingInstruments || Date.now() < refreshInstrumentsAt) return
  refreshingInstruments = true
  void fetch(MASTER, { signal: AbortSignal.timeout(15_000) })
    .then(async (response) => {
      if (!response.ok) throw new Error('SmartAPI instrument list is unavailable')
      const rows = await response.json() as MasterInstrument[]
      const bySymbol = new Map<string, Instrument>()
      for (const row of rows) {
        if (row.exch_seg === 'NSE' && row.symbol.endsWith('-EQ')) bySymbol.set(`${row.symbol.slice(0, -3)}.NS`, row)
        if (row.exch_seg === 'BSE' && !row.expiry) {
          bySymbol.set(`${row.symbol}.BO`, row)
          bySymbol.set(`${row.token}.BO`, row)
        }
      }
      instruments = bySymbol
      refreshInstrumentsAt = Date.now() + 12 * 60 * 60 * 1000
    })
    .catch(() => { refreshInstrumentsAt = Date.now() + 60_000 })
    .finally(() => { refreshingInstruments = false })
}

async function searchInstrument(symbol: string, key: string, token: string): Promise<Instrument | null> {
  const exchange = symbol.endsWith('.NS') ? 'NSE' : 'BSE'
  const base = symbol.slice(0, -3)
  const wait = nextSearch - Date.now()
  if (wait > 0) await delay(wait)
  // SmartAPI allows one Search Scrip call per second. Quote batches run serially.
  nextSearch = Date.now() + 1_050
  const data = await request<SearchInstrument[] | null>(
    '/order/v1/searchScrip', { exchange, searchscrip: base }, key, token,
  )
  const match = (data ?? []).find((row) => row.exchange === exchange && /^\d+$/.test(row.symboltoken)
    && (exchange === 'NSE' ? row.tradingsymbol === `${base}-EQ`
      : row.tradingsymbol === base || row.symboltoken === base))
  return match ? { exch_seg: exchange, symbol: base, token: match.symboltoken } : null
}

async function resolveInstruments(batch: Pending[], key: string, token: string) {
  if (batch.some(({ symbol }) => !INDEX_INSTRUMENTS.has(symbol))) refreshInstruments()
  const bySymbol = new Map<string, Instrument>()
  let searches = 0
  for (const symbol of new Set(batch.map((item) => item.symbol))) {
    const listed = INDEX_INSTRUMENTS.get(symbol) ?? instruments.get(symbol)
    if (listed) {
      bySymbol.set(symbol, listed)
      continue
    }
    const saved = resolved.get(symbol)
    if (saved && saved.expires > Date.now()) {
      if (saved.instrument) bySymbol.set(symbol, saved.instrument)
      continue
    }
    // Bound the wait for an uncached batch. The app can fall back to Yahoo for the rest.
    if (searches >= 3) continue
    searches++
    const instrument = await searchInstrument(symbol, key, token).catch(() => null)
    resolved.set(symbol, { instrument, expires: Date.now() + (instrument ? 12 * 60 * 60_000 : 60_000) })
    if (resolved.size > 2_000) {
      const oldest = resolved.keys().next().value
      if (oldest !== undefined) resolved.delete(oldest)
    }
    if (instrument) bySymbol.set(symbol, instrument)
  }
  return bySymbol
}

function readQuote(symbol: string, instrument: Instrument, q: FullQuote): Quote | null {
  if (!Number.isFinite(q.ltp) || q.ltp <= 0 || !Number.isFinite(q.close) || q.close <= 0) return null
  const traded = quoteTime(q.exchTradeTime)
  const time = traded && traded > 946_684_800 ? traded : quoteTime(q.exchFeedTime)
  if (!time) return null
  const now = Date.now() / 1000
  const ist = new Date((now + 19_800) * 1000)
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes()
  const session = ist.getUTCDay() >= 1 && ist.getUTCDay() <= 5 && minutes >= 9 * 60 + 15 && minutes < 15 * 60 + 30
  const recent = time >= now - 20 * 60 && time <= now + 60

  return {
    symbol, name: instrument.name || instrument.symbol, exchange: instrument.exch_seg, currency: 'INR', type: instrument.type ?? 'EQUITY', source: 'angel-one',
    price: q.ltp, prevClose: q.close, change: q.ltp - q.close, changePct: (q.ltp - q.close) / q.close * 100,
    open: q.open || null, dayHigh: q.high || null, dayLow: q.low || null, high52: q.week52High || null, low52: q.week52Low || null,
    volume: q.tradeVolume ?? null, marketOpen: process.env.MONIFY_FORCE_OPEN === '1' || (session && recent), time,
  }
}

async function flushQuotes(key: string, token: string) {
  const batch = pending.splice(0, 50)
  const results = new Map<string, Quote | null>()
  try {
    if (Date.now() < retryAfter) return
    const bySymbol = await resolveInstruments(batch, key, token)
    const exchangeTokens: Record<string, string[]> = {}
    for (const { symbol } of batch) {
      const instrument = bySymbol.get(symbol)
      if (!instrument) continue
      const tokens = exchangeTokens[instrument.exch_seg] ??= []
      if (!tokens.includes(instrument.token)) tokens.push(instrument.token)
    }
    if (!Object.keys(exchangeTokens).length) return
    nextBatch = Date.now() + 1_050
    const data = await request<{ fetched?: FullQuote[] }>('/market/v1/quote/', { mode: 'FULL', exchangeTokens }, key, token)
    const fetched = new Map((data?.fetched ?? []).map((quote) => [`${quote.exchange}:${quote.symbolToken}`, quote]))
    for (const { symbol } of batch) {
      const instrument = bySymbol.get(symbol)
      if (!instrument) continue
      const quote = fetched.get(`${instrument.exch_seg}:${instrument.token}`)
      if (quote) results.set(symbol, readQuote(symbol, instrument, quote))
    }
  } catch {
    retryAfter = Date.now() + 30_000
  } finally {
    for (const { symbol, resolve } of batch) resolve(results.get(symbol) ?? null)
    batchRunning = false
    if (pending.length) scheduleQuotes(key, token)
  }
}

function scheduleQuotes(key: string, token: string) {
  if (batchRunning) return
  batchRunning = true
  setTimeout(() => void flushQuotes(key, token), Math.max(25, nextBatch - Date.now()))
}

export async function angelQuote(symbol: string): Promise<Quote | null> {
  const auth = credentials()
  if (!auth || (!INDEX_INSTRUMENTS.has(symbol) && !/\.(NS|BO)$/.test(symbol)) || Date.now() < retryAfter || pending.length >= 100) return null
  return new Promise((resolve) => { pending.push({ symbol, resolve }); scheduleQuotes(auth.key, auth.token) })
}

const indianDateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export async function angelIndexChart(symbol: string, range: string): Promise<Bar[] | null> {
  const instrument = INDEX_INSTRUMENTS.get(symbol)
  const auth = credentials()
  if (!instrument || !auth) return null
  const { days, interval } = INDEX_RANGES[range] ?? INDEX_RANGES['6M']
  const now = Date.now()
  const rows = await request<[string, number, number, number, number, number][] | null>(
    '/historical/v1/getCandleData', {
      exchange: instrument.exch_seg, symboltoken: instrument.token, interval,
      fromdate: indianDateTime.format(now - days * 86_400_000), todate: indianDateTime.format(now),
    }, auth.key, auth.token, 6_000,
  ).catch(() => null)
  if (!rows?.length) return null
  const bars = rows.flatMap(([date, open, high, low, close, volume]) => {
    const time = Date.parse(date) / 1000
    return [time, open, high, low, close].every(Number.isFinite) ? [{ time, open, high, low, close, volume: volume ?? 0 }] : []
  }).sort((a, b) => a.time - b.time)
  if (!bars.length) return null
  if (range === '1D') return latestMarketDay(bars, 'IN')
  return range === '5Y' ? weeklyIndiaBars(bars) : bars
}
