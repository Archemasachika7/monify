import { Hono, type Context } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { secureHeaders } from 'hono/secure-headers'
import { compress } from 'hono/compress'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { closeDb, db, dbKind, initDb } from './db'
import { vault } from './vault'
import { profile } from './profile'
import { chatStreams, isAdmin, social } from './social'
import { jobStatus, startJobs } from './jobs'
import { dbLimiter } from './rateLimit'
import { currentUser, endSession, hashPassword, startSession, validEmail, verifyPassword, type User } from './auth'
import { listDownloads, readDownload } from './downloads'
import { companyLogo } from './logos'
import { handleMcp } from './mcp'
import { createToken, listTokens, mcpMode, revokeToken, TokenError } from './tokens'
import { nseEnabled, nseOverview, nseSecurity, nseSymbol } from './nseMcp'
import { INDICES, chart, normSymbol, quote, quotes, search } from './market'
import { OrderConflict, TradeError, cancelOrder, matchOpen, placeOrder, portfolio, resetDemo, setupDemo } from './trading'
import { authorizesCron, clientAddress, loginLimiter } from './requestGuards'
import { ForecastError, forecastConfig, hostedForecast } from './forecastApi'
import { NewsError, news, newsProvider } from './news'
import { usdInrReference } from './fxReference'
import { AssistantError, MAX_QUESTION, ask, assistantConfig } from './assistant'

type Env = { Variables: { user: User } }
export const app = new Hono<Env>()

app.use('*', secureHeaders({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicyReportOnly: {
    defaultSrc: ["'self'"], baseUri: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"],
    formAction: ["'self'"], scriptSrc: ["'self'", "'wasm-unsafe-eval'"], workerSrc: ["'self'"],
    styleSrc: ["'self'", 'https://fonts.googleapis.com'], styleSrcAttr: ["'unsafe-inline'"],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'", 'https://api.github.com'],
  },
}))
app.use('/api/*', compress())
app.use('/api/auth/*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next() })

const bad = (c: Context, msg: string, code: 400 | 401 | 404 | 409 | 429 = 400) => c.json({ error: msg }, code)
const body = async (c: Context) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>

// ── simple per-IP throttle for auth endpoints ──
const limitLogin = loginLimiter()
function throttled(c: Context) {
  const retryAfter = limitLogin(clientAddress(c))
  if (retryAfter) c.header('Retry-After', String(retryAfter))
  return retryAfter > 0
}

// Which AI features this server allows. Holds no secrets, so the public setup guide can use it.
app.get('/api/setup', async (c) => c.json({
  mcp: mcpMode(), downloads: await listDownloads(), news: newsProvider() !== null, assistant: assistantConfig() !== null,
}))
app.get('/downloads/:file', async (c) => await readDownload(c.req.param('file')) ?? c.text('This download is not available.', 404))
// Uses API tokens only, never the login cookie.
app.all('/mcp', handleMcp)

app.get('/api/health', (c) => {
  c.header('Cache-Control', 'no-store')
  return c.json({ ok: true, db: dbKind, orderRequestIds: true, vaultVersion: 1, jobs: jobStatus(), chatStreams: chatStreams() })
})

// ── auth ──
app.post('/api/auth/signup', async (c) => {
  if (throttled(c)) return bad(c, 'Too many attempts. Wait a minute.', 429)
  const b = await body(c)
  const name = String(b.name ?? '').trim().slice(0, 80)
  const email = String(b.email ?? '').trim().toLowerCase()
  const password = String(b.password ?? '')
  if (!name) return bad(c, 'Enter your name.')
  if (!validEmail(email)) return bad(c, 'Enter a valid email address.')
  if (password.length < 8) return bad(c, 'Password must be at least 8 characters.')
  const exists = await db('SELECT 1 FROM users WHERE email=$1', [email])
  if (exists.length) return bad(c, 'An account with this email already exists. Log in instead.', 409)
  const [u] = await db<{ id: number }>('INSERT INTO users (email, name, pass_hash) VALUES ($1,$2,$3) RETURNING id',
    [email, name, await hashPassword(password)])
  await setupDemo(u.id)
  await startSession(c, u.id)
  return c.json({ ok: true })
})

app.post('/api/auth/login', async (c) => {
  if (throttled(c)) return bad(c, 'Too many attempts. Wait a minute.', 429)
  const b = await body(c)
  const email = String(b.email ?? '').trim().toLowerCase()
  const [u] = await db<{ id: number; pass_hash: string }>('SELECT id, pass_hash FROM users WHERE email=$1', [email])
  if (!u || !(await verifyPassword(String(b.password ?? ''), u.pass_hash))) return bad(c, 'Email or password is wrong.', 401)
  await startSession(c, u.id)
  return c.json({ ok: true })
})

app.post('/api/auth/logout', async (c) => { await endSession(c); return c.json({ ok: true }) })

app.get('/api/me', async (c) => {
  c.header('Cache-Control', 'no-store')
  const u = await currentUser(c)
  return c.json({ user: u && { ...u, admin: isAdmin(u) } })
})

// ── public market data ──
app.get('/api/quote', async (c) => {
  const syms = (c.req.query('symbols') ?? '').split(',').filter(Boolean)
  if (!syms.length) return bad(c, 'symbols required')
  // This route needs no login, so limit each request.
  return c.json({ quotes: await quotes([...new Set(syms.map(normSymbol))].slice(0, 40)) })
})
app.get('/api/indices', async (c) => {
  const qs = await quotes(INDICES.map((i) => i.symbol))
  return c.json({ indices: INDICES.map((i) => ({ ...i, quote: qs.find((x) => x.symbol === i.symbol) ?? null })) })
})
app.get('/api/chart', async (c) => {
  try {
    return c.json(await chart(c.req.query('symbol') ?? '', c.req.query('range') ?? '6M'))
  } catch (e) { return bad(c, (e as Error).message, 404) }
})
app.get('/api/search', async (c) => c.json({ results: await search(c.req.query('q') ?? '').catch(() => []) }))

// Authenticated scheduler entry point for demo order matching.
app.get('/api/cron/match', async (c) => {
  c.header('Cache-Control', 'no-store')
  const secret = process.env.CRON_SECRET
  if (!secret) return c.json({ error: 'Order matching is not configured for scheduled access.' }, 503)
  if (!authorizesCron(c.req.header('authorization'), secret)) return bad(c, 'Unauthorized.', 401)
  const users = await db<{ user_id: number }>(`SELECT DISTINCT user_id FROM orders WHERE status='OPEN'`)
  for (const u of users) await matchOpen(u.user_id).catch(() => {})
  return c.json({ checked: users.length })
})

// ── everything below needs a session ──
const authed = new Hono<Env>()
authed.use('*', async (c, next) => {
  const u = await currentUser(c)
  if (!u) return bad(c, 'Please log in.', 401)
  c.set('user', u)
  await next()
})

authed.route('/vault', vault)
authed.route('/profile', profile)
authed.route('/social', social)
authed.get('/portfolio', async (c) => c.json(await portfolio(c.get('user').id)))
authed.get('/logo/:symbol', async (c) => {
  const { logo, settled } = await companyLogo(normSymbol(c.req.param('symbol')))
  // With no logo, send an empty reply. The app keeps showing the initials, and the browser console stays clear of errors.
  if (!logo) return c.body(null, 204, { 'Cache-Control': settled ? 'private, max-age=86400' : 'no-store' })
  return c.body(logo.body, 200, { 'Content-Type': logo.type, 'Cache-Control': 'private, max-age=604800' })
})
// NSE India data, shared between users through the cache in nseMcp.ts. Off unless NSE_MCP=on; see the terms note there.
authed.use('/nse/*', async (c, next) => {
  if (!nseEnabled()) return c.json({ error: 'NSE data is turned off on this server.' }, 503)
  await next()
})
authed.get('/nse/overview', async (c) => {
  try { return c.json(await nseOverview()) } catch (e) {
    console.error('[nse]', (e as Error).message)
    return c.json({ error: 'NSE data is unavailable right now. It will retry shortly.' }, 502)
  }
})
authed.get('/nse/security', async (c) => {
  const symbol = nseSymbol(c.req.query('symbol') ?? '')
  if (!symbol) return bad(c, 'Enter an NSE stock, such as RELIANCE.NS.')
  try { return c.json(await nseSecurity(symbol)) } catch (e) {
    console.error('[nse]', (e as Error).message)
    return c.json({ error: 'NSE data is unavailable right now. It will retry shortly.' }, 502)
  }
})

// Tokens need the login cookie, so one API token can never create or revoke another.
authed.use('/tokens/*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next() })
authed.get('/tokens', async (c) => c.json({ mcp: mcpMode(), tokens: await listTokens(c.get('user').id) }))
authed.post('/tokens', async (c) => {
  try { return c.json(await createToken(c.get('user').id, await body(c))) }
  catch (e) { if (e instanceof TokenError) return bad(c, e.message); throw e }
})
authed.delete('/tokens/:id', async (c) =>
  (await revokeToken(c.get('user').id, Number(c.req.param('id'))) ? c.json({ ok: true }) : bad(c, 'Token not found.', 404)))

// Headlines for one stock. Off unless the owner sets MONIFY_NEWS_KEY; see server/news.ts for the terms.
// USD/INR daily reference rates for the chart forecast. Fetched only when someone turns the forecast on.
authed.get('/fx/usdinr', async (c) => {
  try {
    return c.json(await usdInrReference())
  } catch (e) {
    return c.json({ error: 'The USD/INR reference rates could not be loaded. Try again in a minute.', detail: (e as Error).message }, 502)
  }
})
authed.get('/news', async (c) => {
  const symbol = normSymbol(c.req.query('symbol') ?? '')
  if (!symbol) return bad(c, 'Choose a stock first.')
  try { return c.json(await news(symbol)) } catch (e) {
    if (e instanceof NewsError && !newsProvider()) return c.json({ error: e.message, off: true }, 503)
    console.error('[news]', (e as Error).message)
    return c.json({ error: 'News is unavailable right now. Try again in a few minutes.' }, 502)
  }
})

// The side bot. Off unless MONIFY_AI_* are set. It only ever sees public facts, never the account.
const limitAssistant = dbLimiter('assistant', 20, 60 * 60_000)
authed.post('/assistant', async (c) => {
  const config = assistantConfig()
  if (!config) return c.json({ error: 'The AI helper is off on this server.', off: true }, 503)
  const b = await body(c)
  const symbol = normSymbol(String(b.symbol ?? ''))
  if (!symbol) return bad(c, 'Choose a stock first.')
  const question = String(b.question ?? '').trim()
  if (!question) return bad(c, 'Type a question first.')
  if (question.length > MAX_QUESTION) return bad(c, `Keep questions under ${MAX_QUESTION} characters.`)
  const wait = await limitAssistant(`user:${c.get('user').id}`)
  if (wait) { c.header('Retry-After', String(wait)); return bad(c, 'That is 20 questions this hour. Try again later.', 429) }
  const [bars, info, headlines] = await Promise.all([
    chart(symbol, '1y').then((r) => r.bars).catch(() => []),
    quote(symbol).catch(() => null),
    newsProvider() ? news(symbol).then((r) => r.items).catch(() => []) : Promise.resolve([]),
  ])
  try {
    return c.json(await ask(config, { symbol, name: info?.name, currency: info?.currency, bars, headlines }, question))
  } catch (e) {
    if (e instanceof AssistantError) return c.json({ error: e.message }, 502)
    throw e
  }
})

authed.post('/account/reset', async (c) => { await resetDemo(c.get('user').id); return c.json({ ok: true }) })

authed.get('/orders', async (c) => {
  const uid = c.get('user').id
  await matchOpen(uid)
  return c.json({ orders: await db('SELECT * FROM orders WHERE user_id=$1 ORDER BY id DESC LIMIT 300', [uid]) })
})
// Each account may place or cancel up to 60 orders a minute, so a runaway script cannot flood the server.
const limitOrders = dbLimiter('orders', 60, 60_000)
async function orderFlood(c: Context<Env>) {
  const wait = await limitOrders(`user:${c.get('user').id}`)
  if (wait) c.header('Retry-After', String(wait))
  return wait > 0
}
authed.post('/orders', async (c) => {
  if (await orderFlood(c)) return bad(c, 'Too many orders in a minute. Wait a moment.', 429)
  const b = await body(c)
  const clientId = z.uuid().optional().safeParse(b.clientId)
  if (!clientId.success) return bad(c, 'clientId must be a UUID.')
  try {
    const order = await placeOrder(c.get('user').id, {
      symbol: String(b.symbol ?? ''), side: b.side as 'BUY', type: b.type as 'MARKET', qty: Number(b.qty),
      limitPrice: b.limitPrice == null ? null : Number(b.limitPrice), source: String(b.source ?? 'manual'),
      clientId: clientId.data?.toLowerCase(),
    })
    return c.json({ order })
  } catch (e) {
    if (e instanceof TradeError) return bad(c, e.message, e instanceof OrderConflict ? 409 : 400)
    throw e
  }
})
authed.delete('/orders/:id', async (c) => {
  if (await orderFlood(c)) return bad(c, 'Too many orders in a minute. Wait a moment.', 429)
  try { await cancelOrder(c.get('user').id, Number(c.req.param('id'))); return c.json({ ok: true }) }
  catch (e) { if (e instanceof TradeError) return bad(c, e.message); throw e }
})

authed.get('/watchlist', async (c) => {
  const rows = await db<{ symbol: string; name: string }>('SELECT symbol, name FROM watchlist WHERE user_id=$1 ORDER BY added_at', [c.get('user').id])
  const qs = await quotes(rows.map((r) => r.symbol))
  return c.json({ items: rows.map((r) => ({ ...r, quote: qs.find((x) => x.symbol === r.symbol) ?? null })) })
})
authed.post('/watchlist', async (c) => {
  const b = await body(c)
  const sym = normSymbol(String(b.symbol ?? ''))
  const qt = await quote(sym).catch(() => null)
  if (!qt) return bad(c, 'Unknown symbol.', 404)
  const [{ n }] = await db<{ n: number }>('SELECT COUNT(*)::int AS n FROM watchlist WHERE user_id=$1', [c.get('user').id])
  if (Number(n) >= 50) return bad(c, 'Watchlist is full (50).')
  await db('INSERT INTO watchlist (user_id, symbol, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [c.get('user').id, qt.symbol, qt.name])
  return c.json({ ok: true })
})
authed.delete('/watchlist/:symbol', async (c) => {
  await db('DELETE FROM watchlist WHERE user_id=$1 AND symbol=$2', [c.get('user').id, normSymbol(c.req.param('symbol'))])
  return c.json({ ok: true })
})

authed.get('/scripts', async (c) =>
  c.json({ scripts: await db('SELECT id, name, symbol, code, updated_at FROM scripts WHERE user_id=$1 ORDER BY updated_at DESC', [c.get('user').id]) }))
authed.post('/scripts', async (c) => {
  const b = await body(c)
  const name = String(b.name ?? 'Untitled strategy').slice(0, 80)
  const code = String(b.code ?? '').slice(0, 50_000)
  const symbol = normSymbol(String(b.symbol ?? 'RELIANCE.NS'))
  if (b.id) {
    const r = await db('UPDATE scripts SET name=$1, code=$2, symbol=$3, updated_at=now() WHERE id=$4 AND user_id=$5 RETURNING id, name, symbol, code, updated_at',
      [name, code, symbol, Number(b.id), c.get('user').id])
    if (!r.length) return bad(c, 'Script not found.', 404)
    return c.json({ script: r[0] })
  }
  const [s] = await db('INSERT INTO scripts (user_id, name, symbol, code) VALUES ($1,$2,$3,$4) RETURNING id, name, symbol, code, updated_at',
    [c.get('user').id, name, symbol, code])
  return c.json({ script: s })
})
authed.delete('/scripts/:id', async (c) => {
  await db('DELETE FROM scripts WHERE id=$1 AND user_id=$2', [Number(c.req.param('id')), c.get('user').id])
  return c.json({ ok: true })
})

// Simulated forecast through a hosted model. Off unless MONIFY_FORECAST_URL and MONIFY_FORECAST_KEY are set.
const limitForecast = dbLimiter('forecast', 30, 60 * 60_000)
authed.get('/forecast', (c) => c.json({ setup: forecastConfig() !== null, model: forecastConfig()?.model ?? null }))
authed.post('/forecast', async (c) => {
  const wait = await limitForecast(`user:${c.get('user').id}`)
  if (wait) { c.header('Retry-After', String(wait)); return bad(c, 'Too many forecasts. Try again later.', 429) }
  const b = await body(c)
  try {
    return c.json(await hostedForecast(normSymbol(String(b.symbol ?? '')), String(b.horizon ?? ''), async (s) => (await chart(s, '1Y')).bars))
  } catch (e) {
    if (e instanceof ForecastError) return c.json({ error: e.message, setup: e.status !== 503 }, e.status)
    return c.json({ error: 'Prices for this stock are not available right now.', setup: true }, 502)
  }
})

app.route('/api', authed)

app.notFound((c) => (c.req.path.startsWith('/api/') ? bad(c, 'Not found', 404) : c.text('Not found', 404)))
app.onError((e, c) => { console.error(e); return c.json({ error: 'Something went wrong. Try again.' }, 500) })

// ── built SPA ──
app.use('/assets/*', serveStatic({ root: './dist', onFound: (_p, c) => { c.header('Cache-Control', 'public, max-age=31536000, immutable') } }))
// These names stay the same after an update, so browsers must check for a newer copy before using a saved one.
// An old page can point to /assets files that no longer exist.
app.use('*', serveStatic({
  root: './dist',
  onFound: (path, c) => { if (/\.(?:html|mjs|webmanifest)$/.test(path)) c.header('Cache-Control', 'no-cache') },
}))
let indexHtml = ''
app.get('*', async (c) => {
  if (c.req.path.startsWith('/api/')) return bad(c, 'Not found', 404)
  indexHtml ||= await readFile('./dist/index.html', 'utf8').catch(() => '<p>Run npm run build first.</p>')
  c.header('Cache-Control', 'no-cache')
  return c.html(indexHtml)
})

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 8787)
  const hostname = process.env.MONIFY_HOST ?? '127.0.0.1'
  // Claim the port before opening the embedded database. Two launches can race.
  let ready = false
  let stopJobs = () => {}
  const listener = serve({ fetch: (req, env) => ready ? app.fetch(req, env) : new Response('Starting KellyOS', { status: 503 }), port, hostname }, async () => {
    try {
      await initDb()
      ready = true
      // Order matching and clean-up loops. MONIFY_JOBS=off turns them off, for example on a second instance.
      if (process.env.MONIFY_JOBS !== 'off') stopJobs = startJobs()
      console.log(`[monify] listening on ${hostname}:${port}`)
    } catch (error) {
      console.error(error)
      listener.close()
      process.exitCode = 1
    }
  })
  // Docker sends SIGTERM on deploy: stop taking requests, let running ones finish, close the database.
  // Open chat streams reconnect to the new container by themselves.
  let stopping = false
  const shutdown = (signal: string) => {
    if (stopping) return
    stopping = true
    console.log(`[monify] ${signal}: shutting down`)
    ready = false
    stopJobs()
    const force = setTimeout(() => process.exit(0), 10_000)
    force.unref()
    listener.close(() => { closeDb().finally(() => process.exit(0)) })
    ;(listener as unknown as { closeAllConnections?: () => void }).closeAllConnections?.()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}
