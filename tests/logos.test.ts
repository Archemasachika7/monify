import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { companyLogo, logoSources } from '../server/logos'
import { NSE_LOGOS } from '../server/nseLogos'

const realFetch = globalThis.fetch
let asked: string[] = []
let answer: (url: string) => Response = () => new Response('Not found', { status: 404 })
const png = (headers: Record<string, string> = {}) => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png', ...headers } })

beforeEach(() => {
  asked = []
  globalThis.fetch = async (input) => { asked.push(String(input)); return answer(String(input)) }
})
after(() => { globalThis.fetch = realFetch })

test('logo sources cover Indian and US stocks, but not indices, currencies or crypto', () => {
  assert.match(logoSources('M&M.NS')[0], /^https:\/\/logoapi\.sh\/ticker\/M%26M\.NS\.png\?.*fallback=none/)
  assert.equal(logoSources('TCS.BO')[0], logoSources('TCS.NS')[0])
  assert.match(logoSources('BF-B')[0], /^https:\/\/logoapi\.sh\/ticker\/BF-B\.png/)
  for (const symbol of ['^NSEI', 'USDINR=X', 'BTC-USD', '500325.BO', '../X.NS', '']) assert.deepEqual(logoSources(symbol), [])
})

test('logos that could not be confirmed stay hidden, even with a Logo.dev key', async () => {
  const before = process.env.LOGO_DEV_SECRET_KEY
  process.env.LOGO_DEV_SECRET_KEY = 'sk_test_only'
  answer = () => png()
  try {
    for (const symbol of ['BRK-A', 'BRK-B', 'BRK.A', 'BRK.B']) {
      // "settled" also shows that Logo.dev was not used, so a saved logo cannot come back.
      assert.deepEqual(await companyLogo(symbol), { logo: null, settled: true }, symbol)
    }
    assert.equal(asked.length, 0)
  } finally {
    if (before === undefined) delete process.env.LOGO_DEV_SECRET_KEY
    else process.env.LOGO_DEV_SECRET_KEY = before
  }
})

test('every listed NSE logo is a picture on a Wikimedia image server', () => {
  for (const [symbol, url] of Object.entries(NSE_LOGOS)) {
    assert.match(symbol, /^[A-Z0-9&-]{1,20}$/)
    assert.match(url, /^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/[^?#]+\.(png|jpe?g)$/i)
  }
})

test('a logo is fetched once for requests made together or later, without account details', async () => {
  answer = () => png()
  const [first, second] = await Promise.all([companyLogo('ONCE'), companyLogo('ONCE')])
  assert.equal(first.logo?.type, 'image/png')
  assert.equal(second, first)
  assert.equal(await companyLogo('ONCE'), first)
  assert.equal(asked.length, 1)
})

test('made-up tiles, SVG files and oversized pictures are not used', async () => {
  answer = () => png({ 'x-logo-fallback': 'tile' })
  assert.deepEqual(await companyLogo('TILE'), { logo: null, settled: true })
  answer = () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } })
  assert.deepEqual(await companyLogo('VECTOR'), { logo: null, settled: true })
  answer = () => new Response(new Uint8Array(200_001), { headers: { 'content-type': 'image/png' } })
  assert.deepEqual(await companyLogo('HUGE'), { logo: null, settled: true })
})

test('a failed source is marked for another try, and a rate limit pauses that source', async () => {
  answer = () => { throw new TypeError('offline') }
  assert.deepEqual(await companyLogo('OFFLINE'), { logo: null, settled: false })
  answer = () => new Response('Slow down', { status: 429, headers: { 'retry-after': '600' } })
  assert.equal((await companyLogo('LIMITED')).settled, false)
  asked = []
  assert.equal((await companyLogo('PAUSED')).settled, false)
  assert.equal(asked.length, 0)
})
