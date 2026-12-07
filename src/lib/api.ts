// Typed client for the KellyOS API (same origin; cookies carry the session).
export type MarketSource = 'angel-one' | 'yahoo' | 'alpaca-iex' | 'alpaca-sip'

export interface Quote {
  symbol: string; name: string; exchange: string; currency: string; type: string
  source?: MarketSource
  price: number; prevClose: number; change: number; changePct: number
  open: number | null; dayHigh: number | null; dayLow: number | null; high52: number | null; low52: number | null
  volume: number | null; marketOpen: boolean; time: number
}
/** Daily USD/INR reference rates (server/fxReference.ts). */
export interface FxSeries { symbol: 'INR=X'; unit: string; source: string; provider: string; asOf: string; fetchedAt: number; stale: boolean; points: { day: string; close: number }[] }
export interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface User { id: number; email: string; name: string; created_at: string; handle: string | null; avatar_at: string | null }
export interface Fund { currency: string; cash: number; startCash: number; invested: number; current: number; netWorth: number; totalPnl: number; realizedPnl: number; dayChange: number }
export interface Holding { symbol: string; name: string; currency: string; qty: number; avg_price: number; ltp: number; invested: number; current: number; pnl: number; pnlPct: number; dayChange: number; dayChangePct: number }
export interface Portfolio { funds: Fund[]; holdings: Holding[] }
export interface Order {
  id: number; symbol: string; name: string; currency: string; side: 'BUY' | 'SELL'; type: 'MARKET' | 'LIMIT'; qty: number
  limit_price: number | null; status: 'OPEN' | 'FILLED' | 'CANCELLED' | 'REJECTED'; fill_price: number | null; charges: number
  pnl: number | null; source: string; note: string | null; created_at: string; filled_at: string | null
}
export interface WatchItem { symbol: string; name: string; quote: Quote | null }
export interface Script { id: number; name: string; symbol: string; code: string; updated_at: string }
export interface SearchResult { symbol: string; name: string; exchange: string; type: string }
export interface IndexItem { symbol: string; label: string; quote: Quote | null }

export interface NseMove { name: string; symbol: string | null; last: number; changePct: number }
type NseRatio = { current: number; percentile: number } | null
export interface NseOverview {
  asOf: string | null; final: boolean; indices: NseMove[]; vix: NseMove | null; vixPercentile: number | null
  breadth: { advanced: number; declined: number; unchanged: number } | null
  yearly: { highs: number | null; lows: number | null }
  gainers: NseMove[]; losers: NseMove[]; sectors: NseMove[]
  valuation: { date: string | null; from: string | null; pe: NseRatio; pb: NseRatio; dividendYield: NseRatio }
  turnover: { date: string | null; stocks: { symbol: string; close: number; changePct: number; value: number }[] }
  missing: string[]
}
export interface NseSecurity {
  symbol: string
  quote: {
    last: number; prevClose: number; changePct: number | null; open: number | null; high: number | null; low: number | null
    volume: number | null; valueCrore: number | null; high52: number | null; low52: number | null; change30: number | null
    series: string | null; asOf: string | null
  } | null
  actions: { exDate: string; purpose: string; type: string; factor: number }[] | null
}

export type TokenScope = 'read' | 'watchlist' | 'paper'
export type McpMode = 'off' | 'read' | 'paper'
export interface Setup { mcp: McpMode; downloads: Partial<Record<'windows' | 'android' | 'mac', { url: string; bytes: number }>>; news?: boolean; assistant?: boolean }
export interface Headline { title: string; source: string; at: string; url: string }
export interface NewsReply { symbol: string; provider: string; items: Headline[]; note?: string }
export interface AssistantReply { answer: string; footer: string; model: string }
export interface ApiToken { id: number; name: string; hint: string; scopes: TokenScope[]; created_at: string; expires_at: string; last_used_at: string | null }

export interface Profile { name: string; email: string; handle: string | null; bio: string | null; avatar_at: string | null; created_at: string }

export class ApiError extends Error {
  status: number
  constructor(msg: string, status: number) { super(msg); this.status = status }
}

async function req<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: init?.json !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  })
  const data = (await r.json().catch(() => ({}))) as { error?: string }
  if (!r.ok) throw new ApiError(data.error ?? `Request failed (${r.status})`, r.status)
  return data as T
}

export const api = {
  health: () => req<{ orderRequestIds?: boolean }>('/health'),
  me: () => req<{ user: User | null }>('/me'),
  signup: (b: { name: string; email: string; password: string }) => req('/auth/signup', { method: 'POST', json: b }),
  login: (b: { email: string; password: string }) => req('/auth/login', { method: 'POST', json: b }),
  logout: () => req('/auth/logout', { method: 'POST', json: {} }),
  quotes: (symbols: string[]) => req<{ quotes: Quote[] }>(`/quote?symbols=${encodeURIComponent(symbols.join(','))}`),
  indices: () => req<{ indices: IndexItem[] }>('/indices'),
  chart: (symbol: string, range: string) => req<{ bars: Bar[]; source?: MarketSource }>(`/chart?symbol=${encodeURIComponent(symbol)}&range=${range}`),
  fxUsdInr: () => req<FxSeries>('/fx/usdinr'),
  search: (q: string) => req<{ results: SearchResult[] }>(`/search?q=${encodeURIComponent(q)}`),
  nseOverview: () => req<NseOverview>('/nse/overview'),
  nseSecurity: (symbol: string) => req<NseSecurity>(`/nse/security?symbol=${encodeURIComponent(symbol)}`),
  setup: () => req<Setup>('/setup'),
  news: (symbol: string) => req<NewsReply>(`/news?symbol=${encodeURIComponent(symbol)}`),
  ask: (symbol: string, question: string) => req<AssistantReply>('/assistant', { method: 'POST', json: { symbol, question } }),
  tokens: () => req<{ mcp: McpMode; tokens: ApiToken[] }>('/tokens'),
  createToken: (b: { name: string; days: number; scopes: TokenScope[] }) => req<{ token: string; item: ApiToken }>('/tokens', { method: 'POST', json: b }),
  revokeToken: (id: number) => req(`/tokens/${id}`, { method: 'DELETE' }),
  portfolio: () => req<Portfolio>('/portfolio'),
  reset: () => req('/account/reset', { method: 'POST', json: {} }),
  orders: () => req<{ orders: Order[] }>('/orders'),
  place: (b: { symbol: string; side: 'BUY' | 'SELL'; type: 'MARKET' | 'LIMIT'; qty: number; limitPrice?: number | null; source?: string; clientId?: string }) =>
    req<{ order: Order }>('/orders', { method: 'POST', json: b }),
  cancel: (id: number) => req(`/orders/${id}`, { method: 'DELETE' }),
  watchlist: () => req<{ items: WatchItem[] }>('/watchlist'),
  watch: (symbol: string) => req('/watchlist', { method: 'POST', json: { symbol } }),
  unwatch: (symbol: string) => req(`/watchlist/${encodeURIComponent(symbol)}`, { method: 'DELETE' }),
  scripts: () => req<{ scripts: Script[] }>('/scripts'),
  saveScript: (b: Partial<Script>) => req<{ script: Script }>('/scripts', { method: 'POST', json: b }),
  deleteScript: (id: number) => req(`/scripts/${id}`, { method: 'DELETE' }),
  profile: () => req<{ profile: Profile }>('/profile'),
  saveProfile: (b: { name: string; handle: string; bio: string }) => req<{ profile: Profile }>('/profile', { method: 'PATCH', json: b }),
  uploadAvatar: (picture: Blob) => req<{ profile: Profile }>('/profile/avatar', { method: 'PUT', body: picture }),
  removeAvatar: () => req<{ profile: Profile }>('/profile/avatar', { method: 'DELETE' }),
  changePassword: (b: { current: string; next: string }) => req<{ ok: true; signedOut: number }>('/profile/password', { method: 'POST', json: b }),
  changeEmail: (b: { email: string; password: string }) => req<{ profile: Profile }>('/profile/email', { method: 'POST', json: b }),
  deleteAccount: (b: { email: string; password: string }) => req<{ ok: true }>('/profile', { method: 'DELETE', json: b }),
}

/** The address of the signed-in user's picture. The upload time in it makes a new picture show at once. */
export const avatarUrl = (u: { avatar_at: string | null }) => u.avatar_at ? `/api/profile/avatar?v=${encodeURIComponent(u.avatar_at)}` : null
