import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { createHash } from 'node:crypto'
import type { User } from './auth'
import { db, dbTransaction } from './db'
import { isArchive, MAX_ARCHIVE, VAULT_QUOTA } from '../src/lib/vaultFormat'

export const vault = new Hono<{ Variables: { user: User } }>()
vault.use('*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next() })
vault.get('/', async (c) => {
  const items = await db('SELECT digest, octet_length(payload) AS bytes, created_at FROM vault_files WHERE user_id=$1 ORDER BY created_at DESC', [c.get('user').id])
  return c.json({ items })
})

// A single SQL statement gives every table the same snapshot, including on Postgres.
vault.get('/snapshot', async (c) => {
  const [row] = await db(`SELECT now() AS exported_at, 1::int AS version,
    ARRAY(SELECT to_jsonb(a) - 'user_id' FROM accounts a WHERE user_id=$1 ORDER BY currency) AS accounts,
    ARRAY(SELECT to_jsonb(h) - 'user_id' FROM holdings h WHERE user_id=$1 ORDER BY symbol) AS holdings,
    ARRAY(SELECT to_jsonb(o) - 'user_id' - 'client_id' FROM orders o WHERE user_id=$1 ORDER BY id) AS orders,
    ARRAY(SELECT to_jsonb(w) - 'user_id' FROM watchlist w WHERE user_id=$1 ORDER BY symbol) AS watchlist,
    ARRAY(SELECT to_jsonb(s) - 'user_id' FROM scripts s WHERE user_id=$1 ORDER BY id) AS scripts`, [c.get('user').id])
  return c.json(row)
})

vault.post('/', bodyLimit({ maxSize: MAX_ARCHIVE }), async (c) => {
  if (c.req.header('content-type') !== 'application/octet-stream') return c.json({ error: 'Expected an encrypted archive.' }, 415)
  const payload = Buffer.from(await c.req.arrayBuffer())
  if (!isArchive(payload)) return c.json({ error: 'Invalid KellyOS archive.' }, 400)
  const digest = createHash('sha256').update(payload).digest('hex')
  const owner = c.get('user').id
  const fits = await dbTransaction(async (query) => {
    await query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner])
    if ((await query('SELECT 1 FROM vault_files WHERE user_id=$1 AND digest=$2', [owner, digest])).length) return true
    const [usage] = await query<{ bytes: number; files: number }>('SELECT COALESCE(SUM(octet_length(payload)),0)::int AS bytes, COUNT(*)::int AS files FROM vault_files WHERE user_id=$1', [owner])
    if (usage.bytes + payload.length > VAULT_QUOTA || usage.files >= 128) return false
    await query("INSERT INTO vault_files(user_id,digest,payload) VALUES($1,$2,decode($3,'base64'))", [owner, digest, payload.toString('base64')])
    return true
  })
  return fits ? c.json({ digest }) : c.json({ error: 'Vault limit reached (64 MiB or 128 archives). Download and remove an older archive.' }, 409)
})

vault.get('/:digest', async (c) => {
  const [row] = await db<{ payload: Uint8Array }>('SELECT payload FROM vault_files WHERE user_id=$1 AND digest=$2', [c.get('user').id, c.req.param('digest')])
  if (!row) return c.json({ error: 'Archive not found.' }, 404)
  return c.body(new Uint8Array(row.payload), 200, { 'Content-Type': 'application/octet-stream' })
})
vault.delete('/:digest', async (c) => {
  const removed = await db('DELETE FROM vault_files WHERE user_id=$1 AND digest=$2 RETURNING digest', [c.get('user').id, c.req.param('digest')])
  return removed.length ? c.json({ ok: true }) : c.json({ error: 'Archive not found.' }, 404)
})
