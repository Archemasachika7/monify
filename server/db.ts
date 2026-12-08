// One tiny query interface over two engines:
//  - production: real Postgres via DATABASE_URL (Antideploy provisions it when it sees the `postgres` driver)
//  - local dev:  embedded PGlite in ./.data (no install needed)
type Row = Record<string, unknown>
export type Query = <T = Row>(text: string, params?: unknown[]) => Promise<T[]>

let q: Query
let disconnect: () => Promise<void>
let transaction: <T>(run: (query: Query) => Promise<T>) => Promise<T>
// LISTEN/NOTIFY: how chat reaches open streams. Works across app instances through Postgres.
let listenTo: (channel: string, onMessage: (payload: string) => void) => Promise<() => Promise<void>>

export async function initDb(): Promise<Query> {
  const url = process.env.DATABASE_URL
  if (url) {
    const postgres = (await import('postgres')).default
    const sql = postgres(url, { max: 5, idle_timeout: 20, prepare: false })
    disconnect = () => sql.end()
    q = async <T,>(text: string, params: unknown[] = []) =>
      (await sql.unsafe(text, params as never[])) as unknown as T[]
    transaction = async (run) => {
      const [result] = await sql.begin(async (tx) => [await run(async <T,>(text: string, params: unknown[] = []) =>
        (await tx.unsafe(text, params as never[])) as unknown as T[])])
      return result
    }
    listenTo = async (channel, onMessage) => {
      const { unlisten } = await sql.listen(channel, (payload) => onMessage(payload))
      return unlisten
    }
    dbKind = 'postgres'
    console.log('[db] postgres')
  } else {
    const { PGlite } = await import('@electric-sql/pglite')
    const { mkdirSync } = await import('node:fs')
    // Only one process may open a PGlite folder. Give a second local server its own with PGLITE_DIR.
    const dir = process.env.PGLITE_DIR ?? './.data/pglite'
    mkdirSync(dir, { recursive: true })
    const db = new PGlite(dir)
    disconnect = () => db.close()
    q = async <T,>(text: string, params: unknown[] = []) => (await db.query(text, params)).rows as T[]
    transaction = (run) => db.transaction((tx) => run(async <T,>(text: string, params: unknown[] = []) =>
      (await tx.query(text, params)).rows as T[]))
    listenTo = async (channel, onMessage) => db.listen(channel, onMessage)
    console.log('[db] pglite (local dev)')
  }
  await migrate()
  return q
}

export const db: Query = (text, params) => q(text, params)
export const dbTransaction = <T>(run: (query: Query) => Promise<T>) => transaction(run)
export let dbKind: 'postgres' | 'pglite' = 'pglite'
export const closeDb = () => disconnect()
/** Calls onMessage for each NOTIFY on the channel. Returns a function that stops listening. */
export const listen = (channel: string, onMessage: (payload: string) => void) => listenTo(channel, onMessage)
export const notify = (channel: string, payload: string) => q('SELECT pg_notify($1, $2)', [channel, payload])

// Hash existing sessions in place. Cookies and expiration dates keep working across the upgrade.
export async function migrateSessionTokens() {
  await db(`UPDATE sessions SET token = 'sha256:' || encode(sha256(convert_to(token, 'UTF8')), 'hex')
            WHERE token !~ '^sha256:[0-9a-f]{64}$'`)
}

// Idempotent schema: safe to run on every start.
async function migrate() {
  const stmts = [
    `CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      pass_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS vault_files (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      digest TEXT NOT NULL,
      payload BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, digest))`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS accounts (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      currency TEXT NOT NULL,
      cash DOUBLE PRECISION NOT NULL,
      start_cash DOUBLE PRECISION NOT NULL,
      PRIMARY KEY (user_id, currency))`,
    `CREATE TABLE IF NOT EXISTS holdings (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      qty INT NOT NULL,
      avg_price DOUBLE PRECISION NOT NULL,
      PRIMARY KEY (user_id, symbol))`,
    `CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      side TEXT NOT NULL,
      type TEXT NOT NULL,
      qty INT NOT NULL,
      limit_price DOUBLE PRECISION,
      status TEXT NOT NULL,
      fill_price DOUBLE PRECISION,
      charges DOUBLE PRECISION NOT NULL DEFAULT 0,
      pnl DOUBLE PRECISION,
      source TEXT NOT NULL DEFAULT 'manual',
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      filled_at TIMESTAMPTZ)`,
    `CREATE INDEX IF NOT EXISTS orders_user_status ON orders (user_id, status)`,
    `CREATE TABLE IF NOT EXISTS watchlist (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL,
      added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, symbol))`,
    `CREATE TABLE IF NOT EXISTS scripts (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL DEFAULT 'RELIANCE.NS',
      code TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    // A client-supplied ID lets an AI retry an order without placing it twice.
    `ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_id TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS orders_user_client ON orders (user_id, client_id)`,
    // Only the hash of each API token is stored. See tokens.ts.
    `CREATE TABLE IF NOT EXISTS api_tokens (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      hint TEXT NOT NULL,
      scopes TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL,
      last_used_at TIMESTAMPTZ)`,
    `CREATE INDEX IF NOT EXISTS api_tokens_user ON api_tokens (user_id)`,
    // Results from the Logo.dev API, shared by all users. An empty image means it had no logo. See logoDev.ts.
    `CREATE TABLE IF NOT EXISTS company_logos (
      symbol TEXT PRIMARY KEY,
      mime TEXT,
      image TEXT,
      checked_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    // Profile: a public handle and bio for the planned feed, and a small picture. See profile.ts.
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS handle TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar BYTEA`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_type TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_at TIMESTAMPTZ`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_handle ON users (lower(handle)) WHERE handle IS NOT NULL`,
    // Social feed. See social.ts and SOCIAL_PLAN.md. Social mode is off until the user turns it on.
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS social_on BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS social_avatar BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS social_bio BOOLEAN NOT NULL DEFAULT true`,
    `CREATE TABLE IF NOT EXISTS posts (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      stats TEXT NOT NULL,
      caption TEXT,
      code TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      hidden_at TIMESTAMPTZ)`,
    `CREATE INDEX IF NOT EXISTS posts_user ON posts (user_id, id)`,
    `CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      post_id INT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      hidden_at TIMESTAMPTZ)`,
    `CREATE INDEX IF NOT EXISTS comments_post ON comments (post_id, id)`,
    `CREATE TABLE IF NOT EXISTS follows (
      follower_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      followee_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (follower_id, followee_id))`,
    `CREATE INDEX IF NOT EXISTS follows_followee ON follows (followee_id)`,
    // Communities, threads, votes, replies and live chat.
    `ALTER TABLE posts ALTER COLUMN stats DROP NOT NULL`,
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS community TEXT NOT NULL DEFAULT 'strategies'`,
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS title TEXT`,
    `CREATE INDEX IF NOT EXISTS posts_community ON posts (community, id)`,
    `ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_id INT REFERENCES comments(id) ON DELETE CASCADE`,
    `CREATE TABLE IF NOT EXISTS votes (
      kind TEXT NOT NULL,
      target_id INT NOT NULL,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      value SMALLINT NOT NULL,
      PRIMARY KEY (kind, target_id, user_id))`,
    `CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      room TEXT NOT NULL,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      hidden_at TIMESTAMPTZ)`,
    `CREATE INDEX IF NOT EXISTS chat_room ON chat_messages (room, id)`,
    // Stored vote totals and reply counts, so feeds read one row per post instead of three sub-queries each.
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS score INT NOT NULL DEFAULT 0`,
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS comment_count INT NOT NULL DEFAULT 0`,
    `ALTER TABLE comments ADD COLUMN IF NOT EXISTS score INT NOT NULL DEFAULT 0`,
    `CREATE TABLE IF NOT EXISTS schema_flags (name TEXT PRIMARY KEY)`,
    `UPDATE posts p SET score = coalesce((SELECT sum(value) FROM votes v WHERE v.kind='post' AND v.target_id=p.id), 0),
       comment_count = (SELECT count(*) FROM comments m WHERE m.post_id=p.id AND m.hidden_at IS NULL)
     WHERE NOT EXISTS (SELECT 1 FROM schema_flags WHERE name='counts_v1')`,
    `UPDATE comments m SET score = coalesce((SELECT sum(value) FROM votes v WHERE v.kind='comment' AND v.target_id=m.id), 0)
     WHERE NOT EXISTS (SELECT 1 FROM schema_flags WHERE name='counts_v1')`,
    `INSERT INTO schema_flags (name) VALUES ('counts_v1') ON CONFLICT DO NOTHING`,
    `CREATE INDEX IF NOT EXISTS votes_user ON votes (user_id, kind)`,
    // Rate limits shared by every app instance and kept across restarts. See rateLimit.ts.
    `CREATE TABLE IF NOT EXISTS rate_buckets (
      key TEXT PRIMARY KEY,
      window_start TIMESTAMPTZ NOT NULL,
      count INT NOT NULL)`,
    // Which posts each person has seen, so For you can sink them. See feedRank.ts.
    `CREATE TABLE IF NOT EXISTS post_views (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, post_id))`,
    `CREATE TABLE IF NOT EXISTS reports (
      kind TEXT NOT NULL,
      target_id INT NOT NULL,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (kind, target_id, user_id))`,
  ]
  for (const s of stmts) await q(s)
  await migrateSessionTokens()
}
