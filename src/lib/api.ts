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
export interface User { id: number; email: string; name: string; created_at: string; handle: string | null; avatar_at: string | null; admin?: boolean }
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
  social: {
    settings: () => req<{ settings: SocialSettings }>('/social/settings'),
    saveSettings: (b: Partial<Omit<SocialSettings, 'handle'>>) => req<{ settings: SocialSettings }>('/social/settings', { method: 'PUT', json: b }),
    feed: (q: { view?: 'all' | 'following'; sort?: 'hot' | 'new' | 'top'; community?: string | null; author?: number; offset?: number } = {}) =>
      req<{ posts: Post[]; next: number | null }>(`/social/feed?view=${q.view ?? 'all'}&sort=${q.sort ?? 'hot'}${q.community ? `&community=${encodeURIComponent(q.community)}` : ''}${q.author ? `&author=${q.author}` : ''}${q.offset ? `&offset=${q.offset}` : ''}`),
    forYou: (exclude: number[]) => req<{ posts: Post[]; more: boolean }>(`/social/foryou?exclude=${exclude.slice(-400).join(',')}`),
    adminReports: () => req<{ items: unknown[] }>('/social/admin/reports'),
    adminAct: (kind: string, id: number, action: 'restore' | 'remove') => req(`/social/admin/reports/${kind}/${id}`, { method: 'POST', json: { action } }),
    seen: (ids: number[]) => req('/social/seen', { method: 'POST', json: { ids } }),
    communities: () => req<{ communities: { id: string; name: string; about: string; posts: number }[]; stockRooms: { id: string; posts: number }[] }>('/social/communities'),
    shareText: (b: { community: string; title: string; body: string }) => req<{ post: Post }>('/social/posts/text', { method: 'POST', json: b }),
    vote: (id: number, value: -1 | 0 | 1) => req<{ score: number; myVote: number }>(`/social/posts/${id}/vote`, { method: 'POST', json: { value } }),
    voteComment: (id: number, value: -1 | 0 | 1) => req<{ score: number; myVote: number }>(`/social/comments/${id}/vote`, { method: 'POST', json: { value } }),
    chat: (room: string, after = 0) => req<{ room: string; messages: ChatMessage[] }>(`/social/chat/${encodeURIComponent(room)}?after=${after}`),
    sendChat: (room: string, body: string) => req<{ id: number }>(`/social/chat/${encodeURIComponent(room)}`, { method: 'POST', json: { body } }),
    reportChat: (id: number) => req(`/social/chat/message/${id}/report`, { method: 'POST', json: { reason: 'other' } }),
    removeChat: (id: number) => req(`/social/chat/message/${id}`, { method: 'DELETE' }),
    post: (id: number) => req<{ post: Post }>(`/social/posts/${id}`),
    shareBacktest: (b: { symbol: string; barSize: 'day' | '15m'; from: number; trades: { time: number; side: 'BUY' | 'SELL'; qty: number; price: number; reason?: string }[]; title: string; caption: string; code?: string | null; flipped?: boolean; community?: string }) =>
      req<{ post: Post }>('/social/posts/backtest', { method: 'POST', json: b }),
    sharePractice: (b: { currency: 'INR' | 'USD'; days: 7 | 30 | 90 | 365; caption: string; showCash: boolean; community?: string }) =>
      req<{ post: Post }>('/social/posts/practice', { method: 'POST', json: b }),
    remove: (id: number) => req(`/social/posts/${id}`, { method: 'DELETE' }),
    report: (id: number, reason: string) => req(`/social/posts/${id}/report`, { method: 'POST', json: { reason } }),
    comments: (id: number) => req<{ comments: PostComment[] }>(`/social/posts/${id}/comments`),
    comment: (id: number, body: string, parentId?: number) => req(`/social/posts/${id}/comments`, { method: 'POST', json: { body, parentId } }),
    removeComment: (id: number) => req(`/social/comments/${id}`, { method: 'DELETE' }),
    reportComment: (id: number, reason: string) => req(`/social/comments/${id}/report`, { method: 'POST', json: { reason } }),
    follow: (userId: number) => req(`/social/follow/${userId}`, { method: 'POST', json: {} }),
    unfollow: (userId: number) => req(`/social/follow/${userId}`, { method: 'DELETE' }),
    facts: (id: number) => req<{ system: string; facts: string; providers: Record<string, { label: string; baseUrl: string }> }>(`/social/facts/${id}`),
    ask: (b: { postId: number; question: string; provider: string; model: string; key: string }) =>
      req<{ answer: string; footer: string; model: string }>('/social/ask', { method: 'POST', json: b }),
  },
}

export interface SocialSettings { on: boolean; showAvatar: boolean; showBio: boolean; handle: string | null }
export interface RunStats {
  kind: 'backtest' | 'practice'; title: string; symbol: string | null; currency: string; barSize: 'day' | '15m' | null
  from: number; to: number; ret: number; buyHold: number | null; maxDrawdown: number; winRate: number | null
  trades: number; closedTrades: number; curve: [number, number][]; marks: [number, 1 | -1][]; costsIncluded: true
  cash?: { start: number; end: number }
}
export interface Post {
  id: number; kind: 'backtest' | 'practice' | 'discussion'; stats: RunStats | null; caption: string | null; code: string | null
  title: string | null; community: string; score: number; myVote: number
  createdAt: string; mine: boolean; underReview: boolean; comments: number; following: boolean; limits: string
  /** Why For you showed it, when there is a clear reason. */
  reason?: string | null
  author: { id: number; handle: string; bio: string | null; avatar: string | null }
}
export interface ChatMessage { id: number; body: string; createdAt: string; mine: boolean; author: { id: number; handle: string; avatar: string | null } }
export interface PostComment { id: number; parentId: number | null; score: number; myVote: number; body: string; createdAt: string; mine: boolean; author: { id: number; handle: string; avatar: string | null } }

/** The address of the signed-in user's picture. The upload time in it makes a new picture show at once. */
export const avatarUrl = (u: { avatar_at: string | null }) => u.avatar_at ? `/api/profile/avatar?v=${encodeURIComponent(u.avatar_at)}` : null
