// Read-only client for NSE India's public MCP servers (https://www.nseindia.in/nse-mcp).
// OFF BY DEFAULT. NSE's Terms of Use bar using its data for virtual trading or simulation, and bar storing it
// without written permission (https://www.nseindia.com/static/nse-terms-of-use). KellyOS offers paper trading,
// so set NSE_MCP=on only with NSE's written permission. Even then, do not save NSE data unless that permission covers it.
// Live values run 1-3 minutes behind. NSE prices are NOT adjusted for splits or bonuses, so they are
// shown as quotes only and never feed the return, volatility or risk models.

const LIVE = 'https://mcp.nseindia.in/cmmkt/mcp'
const DAILY = 'https://mcp.nseindia.in/bhavcopy/cm/mcp'

// Only these tools can be called. NSE's servers also list maintenance tools that the app must never use.
const TOOLS = {
  cm_get_live_indices: LIVE,
  cm_get_market_wrap: LIVE,
  cm_get_stock_quote: LIVE,
  get_market_mood: DAILY,
  get_index_valuation: DAILY,
  get_top_by_volume: DAILY,
  get_corporate_actions: DAILY,
} as const
type Tool = keyof typeof TOOLS

export const nseEnabled = () => process.env.NSE_MCP === 'on'

// ── transport ──

const sessions = new Map<string, Promise<string | null>>()
let nextId = 1

async function post(url: string, message: Record<string, unknown>, session: string | null) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-06-18',
      ...(session ? { 'Mcp-Session-Id': session } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', ...message }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`NSE returned ${response.status}`)
  return response
}

async function reply(response: Response): Promise<Json> {
  const text = await response.text()
  const payload = response.headers.get('content-type')?.includes('text/event-stream')
    ? text.split(/\r?\n/).filter((line) => line.startsWith('data:')).pop()?.slice(5) ?? ''
    : text
  return object(JSON.parse(payload))
}

function connect(url: string) {
  const existing = sessions.get(url)
  if (existing) return existing
  const session = (async () => {
    const response = await post(url, {
      id: nextId++, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'paper-trading-app', version: '1.0.0' } },
    }, null)
    const id = response.headers.get('mcp-session-id')
    const body = await reply(response)
    if (body.error) throw new Error('NSE refused the connection')
    await post(url, { method: 'notifications/initialized' }, id)
    return id
  })()
  sessions.set(url, session)
  session.catch(() => sessions.delete(url))
  return session
}

async function callTool(tool: Tool, args: Record<string, unknown>): Promise<Json> {
  const url = TOOLS[tool]
  const session = await connect(url)
  try {
    const body = await reply(await post(url, { id: nextId++, method: 'tools/call', params: { name: tool, arguments: args } }, session))
    const result = object(body.result)
    if (body.error || result.isError === true) throw new Error(`NSE could not answer ${tool}`)
    return object(JSON.parse(text(object(list(result.content)[0]).text) ?? ''))
  } catch (error) {
    sessions.delete(url) // reconnect next time
    throw error
  }
}

// Every user shares one upstream call. Failures are remembered briefly so an outage is not hammered.
const cache = new Map<string, { until: number; value: Promise<Json> }>()
function cached(tool: Tool, args: Record<string, unknown>, ttl: number): Promise<Json> {
  const key = `${tool}:${JSON.stringify(args)}`
  const hit = cache.get(key)
  if (hit && hit.until > Date.now()) return hit.value
  const entry = { until: Date.now() + ttl, value: callTool(tool, args) }
  cache.delete(key)
  cache.set(key, entry)
  if (cache.size > 500) cache.delete(cache.keys().next().value!)
  entry.value.catch(() => { entry.until = Math.min(entry.until, Date.now() + 15_000) })
  return entry.value
}

// ── parsing: treat everything from upstream as untrusted ──

type Json = Record<string, unknown>
const object = (value: unknown): Json => (value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {})
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const text = (value: unknown) => (typeof value === 'string' && value ? value.slice(0, 2_000_000) : null)

export interface NseMove { name: string; symbol: string | null; last: number; changePct: number }

function moves(value: unknown): NseMove[] {
  return list(value).flatMap((raw) => {
    const item = object(raw)
    const name = text(item.name) ?? text(item.indexName)
    const last = number(item.last) ?? number(item.lastPrice)
    const changePct = number(item.percChange)
    return name && last !== null && changePct !== null ? [{ name, symbol: text(item.symbol), last, changePct }] : []
  })
}

export type NseRaw = Partial<Record<'sectors' | 'wrap' | 'mood' | 'valuation' | 'turnover', Json>>

export function buildOverview(raw: NseRaw) {
  const wrap = object(raw.wrap)
  const stocks = object(wrap.stocks)
  const yearly = object(wrap.fiftyTwoWeek)
  const movers = object(wrap.niftyMovers)
  const vixRange = object(object(object(raw.mood).india_vix).range)
  const valuation = object(raw.valuation)
  const advanced = number(stocks.advanced)
  const declined = number(stocks.declined)
  const ratio = (value: unknown) => {
    const item = object(value)
    const current = number(item.current)
    const percentile = number(item.percentile)
    return current !== null && percentile !== null ? { current, percentile } : null
  }
  return {
    asOf: text(wrap.nseTimestamp),
    final: wrap.final === true,
    indices: moves([wrap.benchmark, ...list(wrap.keyBenchmarks)]),
    vix: moves([wrap.vix])[0] ?? null,
    vixPercentile: number(vixRange.percentile),
    breadth: advanced !== null && declined !== null ? { advanced, declined, unchanged: number(stocks.unchanged) ?? 0 } : null,
    yearly: { highs: number(yearly.newHighs), lows: number(yearly.newLows) },
    gainers: moves(movers.gainers),
    losers: moves(movers.losers),
    sectors: moves(object(object(raw.sectors).indices).sectoral).sort((a, b) => b.changePct - a.changePct),
    valuation: {
      date: text(valuation.date), from: text(valuation.window_from),
      pe: ratio(valuation.pe), pb: ratio(valuation.pb), dividendYield: ratio(valuation.div_yield_pct),
    },
    turnover: {
      date: text(object(raw.turnover).date),
      stocks: list(object(raw.turnover).stocks).flatMap((entry) => {
        const item = object(entry)
        const symbol = text(item.symbol)
        const close = number(item.close)
        const changePct = number(item.pct_change)
        const value = number(item.traded_value)
        return symbol && close !== null && changePct !== null && value !== null && value > 0 ? [{ symbol, close, changePct, value }] : []
      }),
    },
  }
}

export function buildSecurity(symbol: string, quote: Json | null, actions: Json | null) {
  const stock = object(object(quote).stock)
  const last = number(stock.lastTradedPrice)
  const prevClose = number(stock.preClosePrice)
  return {
    symbol,
    quote: last !== null && prevClose !== null && last > 0 ? {
      last, prevClose, changePct: number(stock.perChange), open: number(stock.openPrice), high: number(stock.highPrice), low: number(stock.lowPrice),
      volume: number(stock.volume), valueCrore: number(stock.value), high52: number(stock.fiftyTwoWeekHigh), low52: number(stock.fiftyTwoWeekLow),
      change30: number(stock.perChange30d), series: text(stock.series), asOf: text(stock.latestTimestamp),
    } : null,
    // null means the lookup failed or was incomplete; an empty list means NSE reported no events.
    actions: actions && !actions.error && !actions.warning && Array.isArray(actions.actions) ? list(actions.actions).flatMap((raw) => {
      const item = object(raw)
      const exDate = text(item.exDate)
      const purpose = text(item.purpose)
      return exDate && purpose ? [{ exDate, purpose, type: text(item.actionType) ?? 'OTHER', factor: number(item.adjustmentFactor) ?? 1 }] : []
    }).sort((a, b) => b.exDate.localeCompare(a.exDate)) : null,
  }
}

// ── API used by the routes ──

const MINUTE = 60_000
const indiaDate = (offsetYears = 0) => {
  const now = new Date()
  now.setUTCFullYear(now.getUTCFullYear() + offsetYears)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now)
}

export async function nseOverview() {
  const requests: Record<keyof NseRaw, Promise<Json>> = {
    sectors: cached('cm_get_live_indices', { group: 'sectoral', nameFilter: '' }, MINUTE),
    wrap: cached('cm_get_market_wrap', {}, MINUTE),
    mood: cached('get_market_mood', { date: 'today' }, 15 * MINUTE),
    valuation: cached('get_index_valuation', { indexName: 'Nifty 50', months: 60, date: 'today' }, 15 * MINUTE),
    turnover: cached('get_top_by_volume', { date: indiaDate(), n: 50, sortBy: 'value' }, 15 * MINUTE),
  }
  const names = Object.keys(requests) as (keyof NseRaw)[]
  const results = await Promise.allSettled(names.map((name) => requests[name]))
  const raw: NseRaw = {}
  const missing: string[] = []
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') raw[names[i]] = result.value
    else missing.push(names[i])
  })
  if (missing.length === names.length) throw new Error('NSE data is unavailable right now.')
  return { ...buildOverview(raw), missing }
}

/** Accepts RELIANCE.NS. Returns null for anything that is not an NSE stock. */
export function nseSymbol(value: string) {
  return /^([A-Z0-9&-]{1,20})\.NS$/.exec(value.trim().toUpperCase())?.[1] ?? null
}

export async function nseSecurity(symbol: string) {
  const [quote, actions] = await Promise.allSettled([
    cached('cm_get_stock_quote', { symbol }, MINUTE),
    cached('get_corporate_actions', { symbol, fromDate: indiaDate(-5), toDate: indiaDate() }, 6 * 60 * MINUTE),
  ])
  if (quote.status === 'rejected' && actions.status === 'rejected') throw new Error('NSE data is unavailable right now.')
  return buildSecurity(symbol, quote.status === 'fulfilled' ? quote.value : null, actions.status === 'fulfilled' ? actions.value : null)
}
