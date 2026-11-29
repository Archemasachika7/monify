import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Hono } from 'hono'

// Use a throwaway database and a fake price feed. Set these before any server code runs.
delete process.env.DATABASE_URL
for (const key of ['ANGEL_ONE_API_KEY', 'ANGEL_ONE_JWT', 'ALPACA_API_KEY_ID', 'ALPACA_API_SECRET_KEY', 'MONIFY_FORCE_OPEN']) delete process.env[key]
process.env.PGLITE_DIR = join(mkdtempSync(join(tmpdir(), 'monify-mcp-')), 'db')

const realFetch = globalThis.fetch
const fakeFetch: typeof fetch = async (input) => {
  const url = new URL(String(input instanceof Request ? input.url : input))
  assert.equal(url.hostname, 'query1.finance.yahoo.com', 'tests must not call any other service')
  const symbol = decodeURIComponent(url.pathname.split('/').pop()!)
  const now = Math.floor(Date.now() / 1000)
  const days = url.searchParams.get('range') === '2y' ? 500 : 1
  let seed = 7
  let close = 100
  const closes = Array.from({ length: days }, () => {
    seed = (seed * 48271) % 2147483647
    return (close *= 1 + (seed / 2147483647 - 0.5) * 0.03)
  })
  return Response.json({ chart: { result: [{
    meta: {
      longName: symbol, currency: symbol.endsWith('.NS') ? 'INR' : 'USD', instrumentType: 'EQUITY', regularMarketPrice: 100,
      previousClose: 99, regularMarketTime: now - 86400, currentTradingPeriod: { regular: { start: now - 90000, end: now - 80000 } },
    },
    timestamp: closes.map((_, i) => now - (days - i) * 86400),
    indicators: { quote: [{
      open: closes, high: closes.map((c) => c * 1.01), low: closes.map((c) => c * 0.99), close: closes, volume: closes.map(() => 1000),
    }] },
  }] } })
}

// Loaded in before() so the settings above apply first.
let server: {
  db: typeof import('../server/db').db
  tokens: typeof import('../server/tokens')
  app: Hono
}
const URL_ = 'http://monify.test/mcp'
let alice = 0
let bob = 0

before(async () => {
  const { db, initDb } = await import('../server/db')
  const { handleMcp } = await import('../server/mcp')
  const { setupDemo } = await import('../server/trading')
  await initDb()
  globalThis.fetch = fakeFetch
  server = { db, tokens: await import('../server/tokens'), app: new Hono().all('/mcp', handleMcp) }
  for (const name of ['alice', 'bob']) {
    const [{ id }] = await db<{ id: number }>('INSERT INTO users (email, name, pass_hash) VALUES ($1,$2,$3) RETURNING id', [`${name}@example.test`, name, 'unused'])
    await setupDemo(id)
    if (name === 'alice') alice = id
    else bob = id
  }
})
beforeEach(async () => {
  process.env.MONIFY_MCP = 'paper'
  await server.db('DELETE FROM api_tokens')
  await server.db('DELETE FROM orders')
})
after(() => {
  globalThis.fetch = realFetch
  // PGlite can keep Node running after the results have been reported.
  setTimeout(() => process.exit(), 500).unref()
})

const make = async (userId: number, scopes: string[] = []) => (await server.tokens.createToken(userId, { name: 'Test', scopes, days: 7 })).token

async function connect(token: string) {
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(URL_), {
    fetch: async (url, init) => server.app.request(String(url), init as RequestInit),
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  }))
  return client
}
type Reply = { isError?: boolean; content: { text: string }[] }
const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args }) as unknown as Reply
  return { failed: result.isError === true, text: result.content[0].text }
}
const raw = (headers: Record<string, string> = {}, init: RequestInit = {}) => server.app.request(URL_, {
  method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }), ...init,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
})

test('MCP is off unless it is explicitly enabled', async () => {
  const { createToken, mcpMode, TokenError } = server.tokens
  assert.deepEqual(['off', '', 'on', 'true', 'PAPER'].map((value) => mcpMode(value)), Array(5).fill('off'))
  const token = await make(alice)
  delete process.env.MONIFY_MCP
  assert.equal((await raw({ Authorization: `Bearer ${token}` })).status, 404)
  await assert.rejects(createToken(alice, { name: 'x', scopes: [], days: 7 }), TokenError)
})

test('only the token hash is stored, and the token is never listed', async () => {
  const { token, item } = await server.tokens.createToken(alice, { name: ' Laptop ', scopes: ['paper'], days: 30 })
  assert.match(token, /^mfy_[A-Za-z0-9_-]{43}$/)
  assert.deepEqual([item.name, item.scopes, item.hint], ['Laptop', ['read', 'paper'], token.slice(-4)])
  assert.ok(!JSON.stringify(await server.db('SELECT * FROM api_tokens')).includes(token))
  const listed = JSON.stringify(await server.tokens.listTokens(alice))
  assert.ok(!listed.includes(token) && !listed.includes('token_hash'))
})

test('bad token requests are refused, and the limit holds for parallel requests', async () => {
  const { createToken, TokenError } = server.tokens
  for (const bad of [{ name: '', days: 7 }, { name: 'a'.repeat(61), days: 7 }, { name: 'x', days: 365 }, { name: 'x', days: 7, scopes: ['admin'] }]) {
    await assert.rejects(createToken(alice, bad), TokenError)
  }
  await assert.rejects(createToken(alice, { name: 'x', days: 7, scopes: ['paper'] }, 'read'), TokenError)
  const results = await Promise.allSettled(Array.from({ length: 14 }, () => make(alice)))
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 10)
})

test('missing, malformed, expired and revoked tokens get 401', async () => {
  const { createToken, revokeToken, verifyToken } = server.tokens
  const token = await make(alice)
  const auth = { Authorization: `Bearer ${token}` }
  assert.equal((await raw(auth)).status, 200)
  const missing = await raw()
  assert.equal(missing.status, 401)
  assert.match(missing.headers.get('www-authenticate') ?? '', /^Bearer/)
  for (const header of [token, `Bearer ${token}x`, `Basic ${token}`, `Bearer mfy_${'A'.repeat(43)}`]) {
    assert.equal((await raw({ Authorization: header })).status, 401)
  }
  assert.equal((await raw({ Cookie: `monify_session=${token}` })).status, 401)
  assert.equal((await server.app.request(`${URL_}?token=${token}`, { method: 'POST' })).status, 401)

  await server.db(`UPDATE api_tokens SET expires_at = now() - interval '1 second'`)
  assert.equal((await raw(auth)).status, 401)

  const second = await createToken(alice, { name: 'Second', days: 7 })
  assert.equal(await revokeToken(bob, second.item.id), false, 'one user must not revoke another user’s token')
  assert.ok(await verifyToken(`Bearer ${second.token}`))
  assert.equal(await revokeToken(alice, second.item.id), true)
  assert.equal(await verifyToken(`Bearer ${second.token}`), null)
})

test('other websites, unsupported methods and large bodies are refused', async () => {
  const auth = { Authorization: `Bearer ${await make(alice)}` }
  assert.equal((await raw({ ...auth, Origin: 'https://evil.example', Host: 'monify.test' })).status, 403)
  assert.equal((await raw({ ...auth, Origin: 'null', Host: 'monify.test' })).status, 403)
  assert.equal((await raw({ ...auth, Origin: 'http://monify.test', Host: 'monify.test' })).status, 200)
  assert.equal((await server.app.request(URL_, { headers: auth })).status, 405)
  assert.equal((await raw(auth, { body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { x: 'a'.repeat(70_000) } }) })).status, 413)
  assert.equal((await raw(auth)).headers.get('cache-control'), 'no-store')
})

test('each token has its own rate limit', async () => {
  const first = { Authorization: `Bearer ${await make(alice)}` }
  const second = { Authorization: `Bearer ${await make(alice)}` }
  for (let i = 0; i < 60; i++) assert.equal((await raw(first)).status, 200)
  const blocked = await raw(first)
  assert.equal(blocked.status, 429)
  assert.ok(Number(blocked.headers.get('retry-after')) > 0)
  assert.equal((await raw(second)).status, 200)
})

test('the official client sees only tools allowed by the token and server', async () => {
  const tools = async (scopes: string[]) => (await (await connect(await make(alice, scopes))).listTools()).tools.map((tool) => tool.name)
  const read = await tools([])
  assert.equal(read.length, 8)
  assert.ok(read.includes('analyze_stock') && !read.includes('add_to_watchlist') && !read.includes('place_demo_order'))
  assert.ok((await tools(['watchlist'])).includes('add_to_watchlist'))
  const full = await tools(['watchlist', 'paper'])
  assert.equal(full.length, 12)
  assert.ok(full.every((name) => !/real|withdraw|deposit|token|reset|script|code/i.test(name)))

  // Turning demo trading off must also stop tokens that already have that permission.
  const client = await connect(await make(alice, ['paper']))
  process.env.MONIFY_MCP = 'read'
  assert.ok(!(await client.listTools()).tools.some((tool) => tool.name === 'place_demo_order'))
  const order = { requestId: randomUUID(), symbol: 'TCS.NS', side: 'BUY', type: 'MARKET', quantity: 1 }
  const refused = await call(client, 'place_demo_order', order).then((reply) => reply.failed, () => true)
  assert.equal(refused, true)
  assert.equal((await server.db('SELECT id FROM orders')).length, 0)
})

test('research tools return calculated results and explain bad input', async () => {
  const client = await connect(await make(alice))
  const analysis = await call(client, 'analyze_stock', { symbol: 'TCS.NS' })
  assert.equal(analysis.failed, false, analysis.text)
  const data = JSON.parse(analysis.text)
  assert.equal(data.symbol, 'TCS.NS')
  assert.ok(data.volatility20.annualized > 0 && data.var95Test.daysTested > 200 && data.warnings.length >= 2)

  const backtest = await call(client, 'backtest_rule', { symbol: 'TCS.NS', family: 'trend' })
  assert.equal(backtest.failed, false, backtest.text)
  const tested = JSON.parse(backtest.text)
  assert.ok(tested.folds.length > 0 && tested.buyAndHold && tested.costBpsPerTrade === 15)
  assert.ok(backtest.text.length < 10_000, 'long price series should be left out')

  assert.match((await call(client, 'analyze_stock', { symbol: 'not a symbol' })).text, /search_stocks/)
  assert.match((await call(client, 'compare_pair', { first: 'TCS.NS', second: 'AAPL' })).text, /same market/)
  assert.equal((await call(client, 'backtest_rule', { symbol: 'TCS.NS', family: 'evil' })).failed, true)
})

test('retrying a demo order does not place it twice', async () => {
  const client = await connect(await make(alice, ['paper']))
  const order = { requestId: randomUUID(), symbol: 'TCS.NS', side: 'BUY', type: 'LIMIT', quantity: 2, limitPrice: 95.5 }
  const replies = await Promise.all([1, 2, 3].map(() => call(client, 'place_demo_order', order)))
  const orders = replies.map((reply) => { assert.equal(reply.failed, false, reply.text); return JSON.parse(reply.text).order })
  assert.equal(new Set(orders.map((item) => item.id)).size, 1)
  assert.deepEqual([orders[0].source, orders[0].status], ['mcp', 'OPEN'])
  assert.equal((await server.db('SELECT id FROM orders')).length, 1)

  const changed = await call(client, 'place_demo_order', { ...order, quantity: 5 })
  assert.equal(changed.failed, true)
  assert.match(changed.text, /already used/)
  // A request ID belongs to one user, so it cannot reveal or block another user's order.
  assert.equal((await call(await connect(await make(bob, ['paper'])), 'place_demo_order', order)).failed, false)
  assert.equal((await server.db('SELECT id FROM orders')).length, 2)
})

test('users cannot see or cancel each other’s demo orders', async () => {
  const mine = await connect(await make(alice, ['paper']))
  const theirs = await connect(await make(bob, ['paper']))
  const placed = await call(mine, 'place_demo_order', { requestId: randomUUID(), symbol: 'TCS.NS', side: 'BUY', type: 'LIMIT', quantity: 1, limitPrice: 90 })
  assert.equal(placed.failed, false, placed.text)
  const { id } = JSON.parse(placed.text).order
  assert.deepEqual(JSON.parse((await call(theirs, 'list_demo_orders')).text).orders, [])
  assert.equal((await call(theirs, 'cancel_demo_order', { orderId: id })).failed, true)
  assert.equal(JSON.parse((await call(mine, 'list_demo_orders')).text).orders[0].status, 'OPEN')
  assert.equal((await call(mine, 'cancel_demo_order', { orderId: id })).failed, false)
})

test('invalid demo orders are refused and nothing is saved', async () => {
  const client = await connect(await make(alice, ['paper']))
  const base = { requestId: randomUUID(), symbol: 'TCS.NS', side: 'BUY', type: 'MARKET', quantity: 1 }
  for (const bad of [
    { quantity: 0 }, { quantity: 1.5 }, { quantity: -1 }, { type: 'LIMIT' }, { limitPrice: 10 }, { requestId: 'retry' },
    { side: 'SELL' }, { quantity: 1_000_000 }, { symbol: "TCS.NS'; DROP--" },
  ]) {
    assert.equal((await call(client, 'place_demo_order', { ...base, ...bad })).failed, true, JSON.stringify(bad))
  }
  assert.equal((await server.db('SELECT id FROM orders')).length, 0)
})

test('watchlist changes stay within one account', async () => {
  const client = await connect(await make(alice, ['watchlist']))
  for (let i = 0; i < 2; i++) assert.equal((await call(client, 'add_to_watchlist', { symbol: 'SBIN.NS' })).failed, false)
  const count = async (id: number) => (await server.db('SELECT symbol FROM watchlist WHERE user_id=$1 AND symbol=$2', [id, 'SBIN.NS'])).length
  assert.deepEqual([await count(alice), await count(bob)], [1, 0])
  assert.equal(JSON.parse((await call(client, 'remove_from_watchlist', { symbol: 'SBIN.NS' })).text).removed, true)
})
