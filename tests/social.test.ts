import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { closeDb, initDb } from '../server/db'
import { app } from '../server/index'
import { setRunBars } from '../server/social'
import { drawdown, practiceStats, RunError, tipText, verifyBacktest } from '../server/socialRun'
import type { Bar } from '../server/market'

const folder = mkdtempSync(join(tmpdir(), 'monify-social-'))
before(async () => {
  delete process.env.DATABASE_URL
  process.env.PGLITE_DIR = join(folder, 'db')
  await initDb()
})
after(async () => {
  await closeDb()
  assert.equal(dirname(resolve(folder)), resolve(tmpdir()))
  rmSync(folder, { recursive: true, force: true })
})

// Ten daily bars that rise from 100 to 145.
const DAY = 86400
const BARS: Bar[] = Array.from({ length: 10 }, (_, i) => ({ time: 1_700_000_000 + i * DAY, open: 100 + i * 5, high: 103 + i * 5, low: 98 + i * 5, close: 102 + i * 5, volume: 1000 }))
const TRADES = [
  { time: BARS[1].time, side: 'BUY', qty: 1000, price: BARS[1].open },
  { time: BARS[6].time, side: 'SELL', qty: 1000, price: BARS[6].open },
]
const run = (trades: unknown) => verifyBacktest({ symbol: 'TEST.NS', currency: 'INR', barSize: 'day', from: BARS[0].time, trades, title: 'Rising test' }, BARS)

test('backtest numbers come from the chart, and edited prices are refused', () => {
  const stats = run(TRADES)
  assert.equal(stats.trades, 2)
  assert.equal(stats.winRate, 100)
  assert.ok(stats.ret > 0 && stats.ret < 30)
  assert.ok(stats.buyHold! > 0)
  assert.equal(stats.curve.length, BARS.length)
  // A sell at a made-up price is refused, so nobody can type their own return.
  assert.throws(() => run([TRADES[0], { ...TRADES[1], price: 500 }]), RunError)
  // A trade on a bar the chart does not have, selling shares never bought, and spending cash the run did not have.
  assert.throws(() => run([{ ...TRADES[0], time: BARS[1].time + 1 }]), RunError)
  assert.throws(() => run([{ ...TRADES[1] }]), RunError)
  assert.throws(() => run([{ ...TRADES[0], qty: 1_000_000 }]), RunError)
  // A stop outside the bar's range is refused.
  assert.throws(() => run([TRADES[0], { ...TRADES[1], price: 10, reason: 'stop' }]), RunError)
})

test('drawdown, practice results and the tip filter', () => {
  assert.equal(Math.round(drawdown([100, 120, 90, 130])), -25)
  const p = practiceStats([{ side: 'BUY', pnl: null, filled_at: '2026-12-01T05:00:00Z' }, { side: 'SELL', pnl: 5000, filled_at: '2026-12-02T05:00:00Z' }], 'INR', 1_000_000, 1_764_000_000, 1_765_000_000)
  assert.equal(p.ret, 0.5)
  assert.equal(p.winRate, 100)
  assert.equal(p.cash, undefined)
  assert.ok(tipText('Buy now before it flies'))
  assert.ok(tipText('Target 2500 by Friday'))
  assert.ok(tipText('Join my paid group'))
  assert.equal(tipText('The rule buys when the 20-day average crosses the 50-day one, and lost money in sideways months.'), null)
})

const PASSWORD = 'test-account-password'
const json = (method: string, cookie: string, body?: unknown) => ({ method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
async function signup(name: string) {
  const res = await app.request('/api/auth/signup', json('POST', '', { name, email: `${name}@example.test`, password: PASSWORD }))
  assert.equal(res.status, 200)
  return res.headers.get('set-cookie')!.split(';')[0]
}
const call = async (method: string, path: string, cookie: string, body?: unknown) => {
  const res = await app.request(`/api/social${path}`, json(method, cookie, body))
  return { status: res.status, body: await res.json().catch(() => null) }
}

test('feed: social mode gates posting and reading, posts are hidden when it is off, reports hide posts', async () => {
  setRunBars(async () => BARS)
  const meera = await signup('meera')
  const arjun = await signup('arjun')
  assert.equal((await app.request('/api/social/feed')).status, 401)

  // Social mode starts off and needs a handle.
  assert.equal((await call('GET', '/settings', meera)).body.settings.on, false)
  assert.equal((await call('PUT', '/settings', meera, { on: true })).status, 400)
  await app.request('/api/profile', json('PATCH', meera, { name: 'Meera', handle: 'meera_tests' }))
  await app.request('/api/profile', json('PATCH', arjun, { name: 'Arjun', handle: 'arjun_tests' }))
  const post = { symbol: 'TEST.NS', barSize: 'day', from: BARS[0].time, trades: TRADES, title: 'Rising test', caption: 'Held up in a rising market.' }
  assert.equal((await call('POST', '/posts/backtest', meera, post)).status, 403)
  assert.equal((await call('PUT', '/settings', meera, { on: true })).status, 200)
  await call('PUT', '/settings', arjun, { on: true })

  // Numbers sent with the post are ignored; edited trade prices are refused; links in captions are refused.
  const made = await call('POST', '/posts/backtest', meera, { ...post, ret: 900, winRate: 100 })
  assert.equal(made.status, 200)
  assert.notEqual(made.body.post.stats.ret, 900)
  assert.equal((await call('POST', '/posts/backtest', meera, { ...post, trades: [TRADES[0], { ...TRADES[1], price: 999 }] })).status, 400)
  assert.equal((await call('POST', '/posts/backtest', meera, { ...post, caption: 'More at t.me/tips' })).status, 400)
  assert.equal((await call('POST', '/posts/backtest', meera, { ...post, caption: 'Buy now!' })).status, 400)
  assert.equal((await call('POST', '/posts/backtest', meera, { ...post, flipped: true })).status, 400)

  const id = made.body.post.id
  assert.equal((await call('GET', '/feed', arjun)).body.posts.length, 1)
  // Comments and follows.
  assert.equal((await call('POST', `/posts/${id}/comments`, arjun, { body: 'What happened in the flat weeks?' })).status, 200)
  assert.equal((await call('GET', `/posts/${id}/comments`, meera)).body.comments.length, 1)
  assert.equal((await call('POST', `/follow/${made.body.post.author.id}`, arjun)).status, 200)
  assert.equal((await call('GET', '/feed?view=following', arjun)).body.posts.length, 1)
  // Only the author can delete.
  assert.equal((await call('DELETE', `/posts/${id}`, arjun)).status, 404)

  // Social mode off hides the post from everyone else at once, but not from its author.
  await call('PUT', '/settings', meera, { on: false })
  assert.equal((await call('GET', '/feed', arjun)).body.posts.length, 0)
  assert.equal((await call('GET', `/posts/${id}`, arjun)).status, 404)
  assert.equal((await call('GET', `/posts/${id}/comments`, arjun)).status, 404)
  assert.equal((await call('GET', '/feed', meera)).body.posts.length, 1)

  // One report alone does not hide a post; two people, or an admin, do. The author sees it marked.
  await call('PUT', '/settings', meera, { on: true })
  const first = await call('POST', `/posts/${id}/report`, arjun, { reason: 'tips' })
  assert.equal(first.status, 200)
  assert.equal(first.body.hidden, false)
  assert.equal((await call('GET', '/feed', arjun)).body.posts.length, 1)
  assert.equal((await call('GET', '/admin/reports', arjun)).status, 404)
  process.env.MONIFY_ADMIN_EMAILS = 'arjun@example.test'
  assert.equal((await call('POST', `/posts/${id}/report`, arjun, { reason: 'tips' })).body.hidden, true)
  assert.equal((await call('GET', '/feed', arjun)).body.posts.length, 0)
  assert.equal((await call('GET', '/feed', meera)).body.posts[0].underReview, true)
  const queue = (await call('GET', '/admin/reports', arjun)).body.items
  assert.equal(queue[0].target_id, id)
  assert.equal(queue[0].hidden, true)
  assert.equal((await call('POST', `/admin/reports/post/${id}`, arjun, { action: 'restore' })).status, 200)
  assert.equal((await call('GET', '/feed', meera)).body.posts[0].underReview, false)
  delete process.env.MONIFY_ADMIN_EMAILS

  // "Ask about this" only goes to known AI services.
  assert.equal((await call('POST', '/ask', arjun, { provider: 'evil', key: 'k', model: 'm', postId: id })).status, 400)
  assert.equal((await call('DELETE', `/posts/${id}`, meera)).status, 200)
})

test('communities: threads, votes, replies, sorting and live chat', async () => {
  const neha = await signup('neha')
  const kabir = await signup('kabir')
  await app.request('/api/profile', json('PATCH', neha, { name: 'Neha', handle: 'neha_tests' }))
  await app.request('/api/profile', json('PATCH', kabir, { name: 'Kabir', handle: 'kabir_tests' }))
  await call('PUT', '/settings', neha, { on: true })

  // Unknown communities are refused; stock rooms are made from the symbol.
  assert.equal((await call('POST', '/posts/text', neha, { community: 'nowhere', title: 'Hello there', body: '' })).status, 400)
  const t = await call('POST', '/posts/text', neha, { community: 'stock:reliance.ns', title: 'How do results days move it?', body: 'Looking at gaps after results.' })
  assert.equal(t.status, 200)
  assert.equal(t.body.post.community, 'stock:RELIANCE.NS')
  assert.equal(t.body.post.stats, null)
  assert.equal((await call('POST', '/posts/text', neha, { community: 'india', title: 'Target 3000 tomorrow', body: '' })).status, 400)
  const id = t.body.post.id

  // Kabir must turn social mode on to vote, reply or chat.
  assert.equal((await call('POST', `/posts/${id}/vote`, kabir, { value: 1 })).status, 403)
  await call('PUT', '/settings', kabir, { on: true })
  assert.equal((await call('POST', `/posts/${id}/vote`, kabir, { value: 1 })).body.score, 1)
  assert.equal((await call('POST', `/posts/${id}/vote`, kabir, { value: 1 })).body.score, 1)
  assert.equal((await call('POST', `/posts/${id}/vote`, neha, { value: 1 })).status, 400)
  const feed = (await call('GET', '/feed?community=stock:RELIANCE.NS&sort=top', kabir)).body.posts
  assert.equal(feed.length, 1)
  assert.equal(feed[0].myVote, 1)
  assert.equal((await call('GET', '/feed?community=us', kabir)).body.posts.length, 0)
  assert.equal((await call('GET', '/feed?sort=hot', kabir)).status, 200)

  // Threaded replies.
  await call('POST', `/posts/${id}/comments`, kabir, { body: 'Gaps faded by the close most times.' })
  const [top] = (await call('GET', `/posts/${id}/comments`, neha)).body.comments
  assert.equal((await call('POST', `/posts/${id}/comments`, neha, { body: 'Over how many results days?', parentId: top.id })).status, 200)
  assert.equal((await call('POST', `/posts/${id}/comments`, neha, { body: 'Bad parent', parentId: 999999 })).status, 404)
  const all = (await call('GET', `/posts/${id}/comments`, kabir)).body.comments
  assert.equal(all[1].parentId, top.id)
  assert.equal((await call('POST', `/comments/${all[1].id}/vote`, kabir, { value: -1 })).body.score, -1)

  // Live chat per room, new messages only, filtered like posts.
  assert.equal((await call('POST', '/chat/india', kabir, { body: 'Nifty quiet today?' })).status, 200)
  assert.equal((await call('POST', '/chat/india', kabir, { body: 'Buy now before 3pm' })).status, 400)
  assert.equal((await call('POST', '/chat/nowhere', kabir, { body: 'hi' })).status, 404)
  const room = (await call('GET', '/chat/india', neha)).body.messages
  assert.equal(room.length, 1)
  assert.equal((await call('GET', `/chat/india?after=${room[0].id}`, neha)).body.messages.length, 0)
  // Social mode off hides that person's chat at once.
  await call('PUT', '/settings', kabir, { on: false })
  assert.equal((await call('GET', '/chat/india', neha)).body.messages.length, 0)
  assert.equal((await call('GET', '/communities', neha)).body.stockRooms[0].id, 'stock:RELIANCE.NS')
})

test('for you: interest, freshness and variety decide the order, and seen posts sink', async () => {
  const { rankForYou } = await import('../server/feedRank')
  const base = { score: 0, comments: 0, ageHours: 1, seen: false, following: false, symbol: null }
  const signals = { authors: new Map([[7, 4]]), communities: new Map([['india', 5]]), symbols: new Set(['TCS.NS']) }
  const order = rankForYou([
    { ...base, id: 1, authorId: 1, community: 'us' },
    { ...base, id: 2, authorId: 2, community: 'stock:TCS.NS' },
    { ...base, id: 3, authorId: 7, community: 'india' },
    { ...base, id: 4, authorId: 7, community: 'india' },
    { ...base, id: 5, authorId: 3, community: 'us', seen: true },
  ], signals)
  // The person's own interests come first, the same author is never twice in a row, and seen posts go last.
  assert.ok([3, 4].includes(order[0].id))
  for (let i = 1; i < order.length; i++) {
    const a = [3, 4].includes(order[i].id), b = [3, 4].includes(order[i - 1].id)
    assert.ok(!(a && b), 'same author twice in a row')
  }
  assert.equal(order[order.length - 1].id, 5)
  assert.ok(order.find((r) => r.id === 2)!.reason!.includes('TCS'))

  // The route: own posts are left out, and pages do not repeat.
  const ira = await signup('ira')
  const dev = await signup('dev')
  await app.request('/api/profile', json('PATCH', ira, { name: 'Ira', handle: 'ira_tests' }))
  await app.request('/api/profile', json('PATCH', dev, { name: 'Dev', handle: 'dev_tests' }))
  await call('PUT', '/settings', ira, { on: true })
  await call('PUT', '/settings', dev, { on: true })
  for (let i = 0; i < 3; i++) await call('POST', '/posts/text', ira, { community: 'beginners', title: `What does slippage mean ${i}?`, body: '' })
  const first = await call('GET', '/foryou', dev)
  assert.equal(first.status, 200)
  assert.ok(first.body.posts.length >= 3)
  assert.ok(first.body.posts.every((p: { mine: boolean }) => !p.mine))
  const ids = first.body.posts.map((p: { id: number }) => p.id)
  const next = await call('GET', `/foryou?exclude=${ids.join(',')}`, dev)
  assert.ok(next.body.posts.every((p: { id: number }) => !ids.includes(p.id)))
  assert.equal((await call('POST', '/seen', dev, { ids })).status, 200)
  assert.ok((await call('GET', '/foryou', ira)).body.posts.every((p: { mine: boolean }) => !p.mine))
})

test('stored counts follow votes and replies, and the chat stream sends messages', async () => {
  const lena = await signup('lena')
  const omar = await signup('omar')
  await app.request('/api/profile', json('PATCH', lena, { name: 'Lena', handle: 'lena_tests' }))
  await app.request('/api/profile', json('PATCH', omar, { name: 'Omar', handle: 'omar_tests' }))
  await call('PUT', '/settings', lena, { on: true })
  await call('PUT', '/settings', omar, { on: true })
  const id = (await call('POST', '/posts/text', lena, { community: 'us', title: 'Counting test thread', body: '' })).body.post.id
  await call('POST', `/posts/${id}/vote`, omar, { value: 1 })
  await call('POST', `/posts/${id}/comments`, omar, { body: 'First reply' })
  await call('POST', `/posts/${id}/comments`, omar, { body: 'Second reply' })
  let post = (await call('GET', `/posts/${id}`, lena)).body.post
  assert.equal(post.score, 1)
  assert.equal(post.comments, 2)
  const [one] = (await call('GET', `/posts/${id}/comments`, lena)).body.comments
  await call('DELETE', `/comments/${one.id}`, omar)
  await call('POST', `/posts/${id}/vote`, omar, { value: 0 })
  post = (await call('GET', `/posts/${id}`, lena)).body.post
  assert.equal(post.score, 0)
  assert.equal(post.comments, 1)

  // The stream sends what is already there, then new messages as they are posted.
  await call('POST', '/chat/us', omar, { body: 'Hello US room' })
  const ctrl = new AbortController()
  const res = await app.request('/api/social/chat/us/stream', { headers: { Cookie: lena }, signal: ctrl.signal })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/)
  const reader = res.body!.getReader()
  const read = async () => new TextDecoder().decode((await reader.read()).value)
  assert.match(await read(), /Hello US room/)
  await call('POST', '/chat/us', omar, { body: 'Second message, live' })
  let got = ''
  for (let i = 0; i < 5 && !got.includes('live'); i++) got += await read()
  assert.match(got, /Second message, live/)
  ctrl.abort()
  await reader.cancel().catch(() => {})
})
