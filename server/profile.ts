// The signed-in user's profile: name, handle and bio, a small picture, password, email and account deletion.
// The picture is resized and re-encoded in the browser (which drops hidden photo details such as location);
// the server only checks that it is a small JPEG, PNG or WebP and keeps it in Postgres with the account.
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getCookie } from 'hono/cookie'
import { db } from './db'
import { COOKIE, endSession, hashPassword, sessionHash, validEmail, verifyPassword, type User } from './auth'
import { loginLimiter } from './requestGuards'

export const MAX_AVATAR = 300 * 1024
export const MAX_BIO = 160
const HANDLE = /^[a-z0-9_]{3,20}$/

/** Links, phone numbers and messaging invites are not allowed in public text, so profiles cannot sell tips. */
export function blockedText(text: string) {
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|io|me|net|org|xyz|link|app)\b|t\.me|wa\.me|telegram|whatsapp)/i.test(text)) return 'Links and messaging invites are not allowed.'
  if (/(\+?\d[\d\s-]{8,}\d)/.test(text)) return 'Phone numbers are not allowed.'
  return null
}

/** The picture's real type from its first bytes. Anything else, including SVG, is refused. */
export function imageType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return 'image/png'
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp'
  return null
}

type Env = { Variables: { user: User } }
export const profile = new Hono<Env>()
const bad = (c: Context, error: string, code: 400 | 401 | 403 | 409 | 413 | 415 | 429 = 400) => c.json({ error }, code)
const body = async (c: Context) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>
// Password checks here are limited per account, so a stolen session cannot guess the password quickly.
const limitChecks = loginLimiter(4096, 8, 15 * 60_000)

profile.use('*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next() })

const read = async (id: number) => (await db<{ name: string; email: string; handle: string | null; bio: string | null; avatar_at: string | null; created_at: string }>(
  'SELECT name, email, handle, bio, avatar_at, created_at FROM users WHERE id=$1', [id]))[0]

async function passwordOk(c: Context<Env>, password: unknown) {
  const id = c.get('user').id
  const wait = limitChecks(`user:${id}`)
  if (wait) { c.header('Retry-After', String(wait)); return 'wait' as const }
  const [row] = await db<{ pass_hash: string }>('SELECT pass_hash FROM users WHERE id=$1', [id])
  return !!row && await verifyPassword(String(password ?? ''), row.pass_hash)
}

profile.get('/', async (c) => c.json({ profile: await read(c.get('user').id) }))

profile.patch('/', async (c) => {
  const b = await body(c)
  const id = c.get('user').id
  const name = String(b.name ?? '').trim().replace(/\s+/g, ' ')
  if (!name || name.length > 80) return bad(c, 'Enter a name of up to 80 characters.')
  const handle = String(b.handle ?? '').trim().replace(/^@/, '').toLowerCase()
  if (handle && !HANDLE.test(handle)) return bad(c, 'A handle is 3 to 20 letters, numbers or underscores.')
  // eslint-disable-next-line no-control-regex
  const bio = String(b.bio ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
  if (bio.length > MAX_BIO) return bad(c, `Keep the bio to ${MAX_BIO} characters.`)
  const blocked = blockedText(bio) ?? blockedText(name)
  if (blocked) return bad(c, blocked)
  if (handle && (await db('SELECT 1 FROM users WHERE lower(handle)=$1 AND id<>$2', [handle, id])).length) return bad(c, 'That handle is taken. Try another.', 409)
  try {
    await db('UPDATE users SET name=$1, handle=$2, bio=$3 WHERE id=$4', [name, handle || null, bio || null, id])
  } catch (e) {
    if (/users_handle|unique/i.test((e as Error).message)) return bad(c, 'That handle is taken. Try another.', 409)
    throw e
  }
  return c.json({ profile: await read(id) })
})

profile.put('/avatar', bodyLimit({ maxSize: MAX_AVATAR, onError: (c) => c.json({ error: 'The picture is too large. Use one under 300 KB.' }, 413) }), async (c) => {
  const bytes = new Uint8Array(await c.req.arrayBuffer())
  const type = imageType(bytes)
  if (!type) return bad(c, 'Use a JPEG, PNG or WebP picture.', 415)
  await db("UPDATE users SET avatar=decode($1,'base64'), avatar_type=$2, avatar_at=now() WHERE id=$3", [Buffer.from(bytes).toString('base64'), type, c.get('user').id])
  return c.json({ profile: await read(c.get('user').id) })
})

profile.delete('/avatar', async (c) => {
  await db('UPDATE users SET avatar=NULL, avatar_type=NULL, avatar_at=NULL WHERE id=$1', [c.get('user').id])
  return c.json({ profile: await read(c.get('user').id) })
})

profile.get('/avatar', async (c) => {
  const [row] = await db<{ avatar: Uint8Array | null; avatar_type: string | null }>('SELECT avatar, avatar_type FROM users WHERE id=$1', [c.get('user').id])
  if (!row?.avatar || !row.avatar_type) return c.body(null, 404)
  // The address carries the upload time, so the browser may keep a copy.
  return c.body(new Uint8Array(row.avatar), 200, { 'Content-Type': row.avatar_type, 'Cache-Control': 'private, max-age=86400' })
})

profile.post('/password', async (c) => {
  const b = await body(c)
  const next = String(b.next ?? '')
  if (next.length < 8) return bad(c, 'The new password must be at least 8 characters.')
  if (next.length > 200) return bad(c, 'The new password is too long.')
  const ok = await passwordOk(c, b.current)
  if (ok === 'wait') return bad(c, 'Too many attempts. Wait a few minutes.', 429)
  if (!ok) return bad(c, 'Your current password is wrong.', 403)
  if (next === String(b.current)) return bad(c, 'Choose a password you are not using now.')
  const id = c.get('user').id
  await db('UPDATE users SET pass_hash=$1 WHERE id=$2', [await hashPassword(next), id])
  // Sign out every other device; this one stays signed in.
  const mine = getCookie(c, COOKIE)
  const ended = await db<{ token: string }>('DELETE FROM sessions WHERE user_id=$1 AND token<>$2 RETURNING token', [id, mine ? sessionHash(mine) : ''])
  return c.json({ ok: true, signedOut: ended.length })
})

profile.post('/email', async (c) => {
  const b = await body(c)
  const email = String(b.email ?? '').trim().toLowerCase()
  if (!validEmail(email)) return bad(c, 'Enter a valid email address.')
  const ok = await passwordOk(c, b.password)
  if (ok === 'wait') return bad(c, 'Too many attempts. Wait a few minutes.', 429)
  if (!ok) return bad(c, 'Your password is wrong.', 403)
  const id = c.get('user').id
  if ((await db('SELECT 1 FROM users WHERE email=$1 AND id<>$2', [email, id])).length) return bad(c, 'Another account uses this email.', 409)
  await db('UPDATE users SET email=$1 WHERE id=$2', [email, id])
  return c.json({ profile: await read(id) })
})

profile.delete('/', async (c) => {
  const b = await body(c)
  const user = c.get('user')
  if (String(b.email ?? '').trim().toLowerCase() !== user.email) return bad(c, 'Type your account email to confirm.')
  const ok = await passwordOk(c, b.password)
  if (ok === 'wait') return bad(c, 'Too many attempts. Wait a few minutes.', 429)
  if (!ok) return bad(c, 'Your password is wrong.', 403)
  // Orders, holdings, scripts, tokens, vault files and sessions go with the account (ON DELETE CASCADE).
  await db('DELETE FROM users WHERE id=$1', [user.id])
  await endSession(c)
  return c.json({ ok: true })
})
