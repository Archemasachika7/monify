import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { closeDb, db, initDb } from '../server/db'
import { app } from '../server/index'
import { blockedText, imageType, MAX_AVATAR } from '../server/profile'

const folder = mkdtempSync(join(tmpdir(), 'monify-profile-'))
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

const PASSWORD = 'test-account-password'
const json = (method: string, cookie: string, body?: unknown) => ({ method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
async function signup(name: string) {
  const res = await app.request('/api/auth/signup', json('POST', '', { name, email: `${name}@example.test`, password: PASSWORD }))
  assert.equal(res.status, 200)
  return res.headers.get('set-cookie')!.split(';')[0]
}
async function login(name: string, password = PASSWORD) {
  const res = await app.request('/api/auth/login', json('POST', '', { email: `${name}@example.test`, password }))
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' }
}
// Sign-in is limited to 10 attempts a minute, so the tests share accounts where they can.
let asha = ''
const me = async (cookie: string) => (await (await app.request('/api/me', { headers: { Cookie: cookie } })).json()).user

// A 1×1 WebP, PNG and JPEG header are enough for the type check.
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x1a, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c, 0x0d, 0, 0, 0, 0x2f, 0, 0, 0, 0x10, 0x07, 0x10, 0x11, 0x11, 0x88, 0x88, 0xfe, 0x07, 0])
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

test('picture type comes from the bytes; text with links or phone numbers is refused', () => {
  assert.equal(imageType(WEBP), 'image/webp')
  assert.equal(imageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'image/png')
  assert.equal(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assert.equal(imageType(SVG), null)
  assert.equal(blockedText('Learning breakouts on Nifty stocks'), null)
  assert.ok(blockedText('Tips at t.me/bigprofits'))
  assert.ok(blockedText('join www.example.com'))
  assert.ok(blockedText('call +91 98765 43210'))
})

test('profile: needs a login, saves name, handle and bio, and keeps handles unique', async () => {
  assert.equal((await app.request('/api/profile')).status, 401)
  asha = await signup('asha')
  const ravi = await signup('ravi')
  const save = (cookie: string, b: unknown) => app.request('/api/profile', json('PATCH', cookie, b))
  const ok = await save(asha, { name: '  Asha   K ', handle: '@Asha_Trades', bio: 'Testing momentum rules.' })
  assert.equal(ok.status, 200)
  const p = (await ok.json()).profile
  assert.deepEqual([p.name, p.handle, p.bio], ['Asha K', 'asha_trades', 'Testing momentum rules.'])
  assert.equal((await me(asha)).handle, 'asha_trades')
  assert.equal((await save(ravi, { name: 'Ravi', handle: 'ASHA_TRADES' })).status, 409)
  assert.equal((await save(ravi, { name: 'Ravi', handle: 'no' })).status, 400)
  assert.equal((await save(ravi, { name: 'Ravi', bio: 'DM me on whatsapp' })).status, 400)
  assert.equal((await save(ravi, { name: 'Ravi', bio: 'x'.repeat(161) })).status, 400)
  assert.equal((await save(ravi, { name: '' })).status, 400)
  // An empty handle clears it.
  assert.equal((await (await save(asha, { name: 'Asha K', handle: '' })).json()).profile.handle, null)
})

test('picture: only small JPEG, PNG or WebP files, readable only by their owner, and removable', async () => {
  const mira = await signup('mira')
  const other = asha
  const put = (bytes: Uint8Array, cookie = mira) => app.request('/api/profile/avatar', { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'image/webp' }, body: bytes })
  assert.equal((await put(SVG)).status, 415)
  const big = new Uint8Array(MAX_AVATAR + 1); big.set(WEBP)
  assert.equal((await put(big)).status, 413)
  const stored = await put(WEBP)
  assert.equal(stored.status, 200)
  assert.ok((await stored.json()).profile.avatar_at)
  const got = await app.request('/api/profile/avatar', { headers: { Cookie: mira } })
  assert.equal(got.status, 200)
  assert.equal(got.headers.get('content-type'), 'image/webp')
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), WEBP)
  // Each user only ever reads their own picture.
  assert.equal((await app.request('/api/profile/avatar', { headers: { Cookie: other } })).status, 404)
  assert.equal((await app.request('/api/profile/avatar', { method: 'DELETE', headers: { Cookie: mira } })).status, 200)
  assert.equal((await app.request('/api/profile/avatar', { headers: { Cookie: mira } })).status, 404)
  assert.equal((await me(mira)).avatar_at, null)
})

test('password change needs the current password and signs out other devices only', async () => {
  const here = await signup('nina')
  const phone = (await login('nina')).cookie
  const change = (b: unknown) => app.request('/api/profile/password', json('POST', here, b))
  assert.equal((await change({ current: 'wrong-password', next: 'a-new-password' })).status, 403)
  assert.equal((await change({ current: PASSWORD, next: 'short' })).status, 400)
  assert.equal((await change({ current: PASSWORD, next: PASSWORD })).status, 400)
  const done = await change({ current: PASSWORD, next: 'a-new-password' })
  assert.equal(done.status, 200)
  assert.equal((await done.json()).signedOut, 1)
  assert.ok(await me(here))
  assert.equal(await me(phone), null)
  assert.equal((await login('nina')).status, 401)
  assert.equal((await login('nina', 'a-new-password')).status, 200)
})

test('email change needs the password and a free address', async () => {
  const kai = await signup('kai')

  const change = (b: unknown) => app.request('/api/profile/email', json('POST', kai, b))
  assert.equal((await change({ email: 'kai2@example.test', password: 'wrong-password' })).status, 403)
  assert.equal((await change({ email: 'asha@example.test', password: PASSWORD })).status, 409)
  assert.equal((await change({ email: 'not-an-email', password: PASSWORD })).status, 400)
  assert.equal((await change({ email: 'Kai2@Example.test', password: PASSWORD })).status, 200)
  assert.equal((await me(kai)).email, 'kai2@example.test')
})

test('deleting an account needs the email and password, and removes everything that belongs to it', async () => {
  const zed = await signup('zed')
  const [{ id }] = await db<{ id: number }>('SELECT id FROM users WHERE email=$1', ['zed@example.test'])
  const remove = (b: unknown) => app.request('/api/profile', json('DELETE', zed, b))
  assert.equal((await remove({ email: 'someone@example.test', password: PASSWORD })).status, 400)
  assert.equal((await remove({ email: 'zed@example.test', password: 'wrong-password' })).status, 403)
  const gone = await remove({ email: 'zed@example.test', password: PASSWORD })
  assert.equal(gone.status, 200)
  assert.match(gone.headers.get('set-cookie') ?? '', /monify_session=;/)
  assert.equal(await me(zed), null)
  for (const table of ['users', 'sessions', 'accounts']) {
    const column = table === 'users' ? 'id' : 'user_id'
    assert.equal((await db(`SELECT 1 FROM ${table} WHERE ${column}=$1`, [id])).length, 0, table)
  }
  assert.equal((await login('zed')).status, 401)
})
