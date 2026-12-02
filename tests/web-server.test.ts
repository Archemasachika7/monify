import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { Hono } from 'hono'
import { currentUser, endSession, startSession } from '../server/auth'
import { closeDb, db, initDb } from '../server/db'
import { app as web } from '../server/index'
import { clientAddress, loginLimiter } from '../server/requestGuards'
import { placeOrder, setupDemo } from '../server/trading'

const app = new Hono()
const realFetch = globalThis.fetch
let userId: number
const dataDir = mkdtempSync(join(tmpdir(), 'monify-web-test-'))

const cookieFor = (token: string) => ({ Cookie: `monify_session=${token}` })
const sessionHash = (token: string) => `sha256:${createHash('sha256').update(token).digest('hex')}`

before(async () => {
  delete process.env.DATABASE_URL
  for (const key of ['ANGEL_ONE_API_KEY', 'ANGEL_ONE_JWT', 'ALPACA_API_KEY_ID', 'ALPACA_API_SECRET_KEY']) delete process.env[key]
  process.env.PGLITE_DIR = join(dataDir, 'db')
  globalThis.fetch = async (input) => {
    const url = new URL(String(input))
    assert.equal(url.hostname, 'query1.finance.yahoo.com')
    return Response.json({ chart: { result: [{ meta: {
      currency: 'USD', instrumentType: 'EQUITY', regularMarketPrice: 100, previousClose: 100,
    } }] } })
  }
  await initDb()
  const [user] = await db<{ id: number }>(
    'INSERT INTO users (email, name, pass_hash) VALUES ($1, $2, $3) RETURNING id',
    ['paper@example.test', 'Test User', 'unused'],
  )
  userId = user.id
  await setupDemo(userId)
  app.post('/start', async (c) => { await startSession(c, userId); return c.json({ ok: true }) })
  app.post('/end', async (c) => { await endSession(c); return c.json({ ok: true }) })
  app.get('/me', async (c) => c.json({ user: await currentUser(c) }))
})

after(async () => {
  globalThis.fetch = realFetch
  await closeDb()
  assert.equal(dirname(resolve(dataDir)), resolve(tmpdir()))
  rmSync(dataDir, { recursive: true, force: true })
})

test('browser sessions are stored as hashes and the stored value cannot be used as a login', async () => {
  const response = await app.request('/start', { method: 'POST' })
  const token = response.headers.get('set-cookie')?.match(/monify_session=([^;]+)/)?.[1]
  assert.ok(token)
  const [row] = await db<{ token: string }>('SELECT token FROM sessions WHERE user_id=$1', [userId])
  assert.equal(row.token, sessionHash(token))
  assert.equal((await (await app.request('/me', { headers: cookieFor(row.token) })).json()).user, null)
  assert.equal((await (await app.request('/me', { headers: cookieFor(token) })).json()).user.id, userId)
  await app.request('/end', { method: 'POST', headers: cookieFor(token) })
  assert.equal((await (await app.request('/me', { headers: cookieFor(token) })).json()).user, null)
})

test('a restart migrates existing cookies in place and preserves expiry', async () => {
  const active = randomBytes(32).toString('base64url')
  const expired = randomBytes(32).toString('base64url')
  await db(`INSERT INTO sessions VALUES ($1, $3, now() + interval '1 day'), ($2, $3, now() - interval '1 day')`, [active, expired, userId])
  const { migrateSessionTokens } = await import('../server/db')
  await migrateSessionTokens()
  await migrateSessionTokens()
  const rows = await db<{ token: string }>('SELECT token FROM sessions ORDER BY token')
  assert.deepEqual(rows.map((row) => row.token), [sessionHash(active), sessionHash(expired)].sort())
  assert.equal((await (await app.request('/me', { headers: cookieFor(active) })).json()).user.id, userId)
  assert.equal((await (await app.request('/me', { headers: cookieFor(expired) })).json()).user, null)
})

test('a confirmed demo order can be retried concurrently without adding a second order', async () => {
  process.env.MONIFY_FORCE_OPEN = '1'
  const input = { symbol: 'TESTING', type: 'LIMIT', side: 'BUY', limitPrice: 110, qty: 1, clientId: randomUUID() } as const
  const replies = await Promise.all(Array.from({ length: 4 }, () => placeOrder(userId, input)))
  assert.equal(new Set(replies.map((order) => order.id)).size, 1)
  assert.equal((await db('SELECT id FROM orders WHERE client_id=$1', [input.clientId])).length, 1)
  assert.equal(replies[0].status, 'FILLED')
  assert.deepEqual(await db('SELECT qty FROM holdings WHERE user_id=$1 AND symbol=$2', [userId, input.symbol]), [{ qty: 1 }])
  assert.deepEqual(await db("SELECT cash FROM accounts WHERE user_id=$1 AND currency='USD'", [userId]), [{ cash: 9900 }])
  await assert.rejects(placeOrder(userId, { ...input, qty: 2 }), /used for a different order/)
  delete process.env.MONIFY_FORCE_OPEN
})

test('the web order route accepts only an optional UUID, and returns a conflict for a different order', async () => {
  const health = await web.request('/api/health')
  assert.equal((await health.json()).orderRequestIds, true)
  assert.equal(health.headers.get('cache-control'), 'no-store')
  const response = await app.request('/start', { method: 'POST' })
  const token = response.headers.get('set-cookie')?.match(/monify_session=([^;]+)/)?.[1]
  assert.ok(token)
  const order = { symbol: 'ROUTETEST', type: 'LIMIT', side: 'BUY', limitPrice: 90, qty: 1 }
  const submit = (payload: object) => web.request('/api/orders', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...cookieFor(token) }, body: JSON.stringify(payload),
  })
  assert.equal((await submit({ ...order, clientId: 'invalid' })).status, 400)
  assert.equal((await submit(order)).status, 200, 'existing callers may omit the UUID')
  const clientId = randomUUID()
  const first = await (await submit({ ...order, clientId })).json()
  const again = await (await submit({ ...order, clientId: clientId.toUpperCase() })).json()
  assert.equal(first.order.id, again.order.id)
  assert.equal((await submit({ ...order, clientId, qty: 2 })).status, 409)
})

test('the cron route requires header authentication and returns a report-only browser policy', async () => {
  delete process.env.CRON_SECRET
  assert.equal((await web.request('/api/cron/match')).status, 503)
  process.env.CRON_SECRET = 'test-scheduler-secret'
  try {
    assert.equal((await web.request('/api/cron/match?key=test-scheduler-secret')).status, 401)
    const response = await web.request('/api/cron/match', { headers: { Authorization: 'Bearer test-scheduler-secret' } })
    assert.equal(response.status, 200)
    assert.equal(typeof (await response.json()).checked, 'number')
    assert.match(response.headers.get('content-security-policy-report-only') ?? '', /script-src 'self'/)
    assert.equal(response.headers.get('content-security-policy'), null)
  } finally { delete process.env.CRON_SECRET }
})

test('the login limiter bounds new client buckets and expires their windows', () => {
  const throttle = loginLimiter(2, 2, 1000)
  for (const client of ['client-a', 'client-b', 'overflow-first', 'overflow-second']) assert.equal(throttle(client, 0), 0)
  assert.equal(throttle('overflow-third', 0), 1)
  assert.equal(throttle('client-a', 0), 0)
  assert.equal(throttle('client-a', 0), 1)
  assert.equal(throttle('client-a', 1000), 0)
  assert.equal(throttle('overflow-third', 1000), 0)
})

test('only configured socket peers can pass a client address', async () => {
  const ips = new Hono().get('/', (c) => c.text(clientAddress(c)))
  const request = (peer: string) => ips.request('/', { headers: { 'X-Forwarded-For': '192.0.2.10, 192.0.2.20' } }, {
    incoming: { socket: { remoteAddress: peer } },
  })
  process.env.MONIFY_TRUSTED_PROXY_IPS = '192.0.2.20,192.0.2.30'
  try {
    assert.equal(await (await request('::ffff:192.0.2.40')).text(), '192.0.2.40')
    assert.equal(await (await request('192.0.2.30')).text(), '192.0.2.10')
  } finally { delete process.env.MONIFY_TRUSTED_PROXY_IPS }
})
