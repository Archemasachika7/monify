import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { closeDb, db, initDb } from '../server/db'
import { logoDevLogo, MAX_LOOKUPS } from '../server/logoDev'

const KEY = 'sk_test_only'
const realFetch = globalThis.fetch
const dataDir = mkdtempSync(join(tmpdir(), 'monify-logo-test-'))
let asked: { host: string; url: string; auth: string | null }[] = []
let api: () => Response = () => new Response(null, { status: 404 })
const found = (url = 'https://img.logo.dev/assets/SIGNED?sig=abc') => Response.json({ data: { url } })
const calls = (host: string) => asked.filter((item) => item.host === host)

before(async () => {
  delete process.env.DATABASE_URL
  for (const name of ['ANGEL_ONE_API_KEY', 'ANGEL_ONE_JWT', 'ALPACA_API_KEY_ID', 'ALPACA_API_SECRET_KEY']) delete process.env[name]
  process.env.PGLITE_DIR = join(dataDir, 'db')
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input))
    asked.push({ host: url.host, url: url.href, auth: new Headers(init?.headers).get('authorization') })
    if (url.host === 'api.logo.dev') return api()
    if (url.host === 'img.logo.dev') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })
    assert.equal(url.hostname, 'query1.finance.yahoo.com')
    if (url.pathname.includes('MADEUP')) return Response.json({ chart: { result: null } })
    return Response.json({ chart: { result: [{ meta: { currency: 'INR', instrumentType: 'EQUITY', regularMarketPrice: 100, previousClose: 100 } }] } })
  }
  await initDb()
})
beforeEach(() => { asked = [] })
after(async () => {
  globalThis.fetch = realFetch
  await closeDb()
  assert.equal(dirname(resolve(dataDir)), resolve(tmpdir()))
  rmSync(dataDir, { recursive: true, force: true })
})

test('a logo is saved, and the key is sent only to the API', async () => {
  api = () => found()
  const first = await logoDevLogo('M&M.NS', KEY)
  assert.deepEqual([...new Uint8Array(first.logo!.body)], [1, 2, 3])
  assert.equal(calls('api.logo.dev')[0].url, 'https://api.logo.dev/v2/brands/logo?ticker=M%26M.NS')
  assert.equal(calls('api.logo.dev')[0].auth, `Bearer ${KEY}`)
  assert.equal(calls('img.logo.dev')[0].auth, null)
  assert.ok(asked.every((item) => !item.url.includes(KEY)))

  asked = []
  const again = await logoDevLogo('M&M.NS', KEY)
  assert.deepEqual([...new Uint8Array(again.logo!.body)], [1, 2, 3])
  assert.equal(asked.length, 0)
})

test('a missing logo is saved, so it is not looked up again straight away', async () => {
  api = () => new Response(null, { status: 404 })
  assert.deepEqual(await logoDevLogo('NOLOGO.NS', KEY), { logo: null, settled: true })
  asked = []
  assert.deepEqual(await logoDevLogo('NOLOGO.NS', KEY), { logo: null, settled: true })
  assert.equal(asked.length, 0)
})

test('made-up symbols, unfinished lookups and links to other sites are not saved', async () => {
  api = () => found()
  assert.equal((await logoDevLogo('MADEUP.NS', KEY)).settled, false)
  assert.equal(calls('api.logo.dev').length, 0)
  api = () => new Response(null, { status: 202 })
  assert.equal((await logoDevLogo('WAITING.NS', KEY)).settled, false)
  api = () => found('https://example.test/assets/logo.png')
  assert.deepEqual(await logoDevLogo('ELSEWHERE.NS', KEY), { logo: null, settled: false })
  assert.equal(calls('example.test').length, 0)
  assert.equal((await db(`SELECT 1 FROM company_logos WHERE symbol IN ('MADEUP.NS', 'WAITING.NS', 'ELSEWHERE.NS')`)).length, 0)
})

test('an old logo stays when the 30-day limit is reached', async () => {
  await db(`INSERT INTO company_logos (symbol, mime, image, checked_at) VALUES ('OLD.NS', 'image/png', 'CQk=', now() - interval '100 days')`)
  await db(`INSERT INTO company_logos (symbol) SELECT 'FILL' || n FROM generate_series(1, ${MAX_LOOKUPS}) AS n`)
  api = () => found()
  const result = await logoDevLogo('OLD.NS', KEY)
  assert.deepEqual([...new Uint8Array(result.logo!.body)], [9, 9])
  assert.equal(calls('api.logo.dev').length, 0)
  await db(`DELETE FROM company_logos WHERE symbol LIKE 'FILL%'`)
})

test('lookups pause when credits run out', async () => {
  api = () => new Response(null, { status: 402 })
  assert.equal((await logoDevLogo('NOCREDIT.NS', KEY)).settled, false)
  asked = []
  api = () => found()
  assert.equal((await logoDevLogo('LATER.NS', KEY)).settled, false)
  assert.equal(calls('api.logo.dev').length, 0)
})
