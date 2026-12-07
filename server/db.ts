// One tiny query interface over two engines:
//  - production: real Postgres via DATABASE_URL (Antideploy provisions it when it sees the `postgres` driver)
//  - local dev:  embedded PGlite in ./.data (no install needed)
type Row = Record<string, unknown>
export type Query = <T = Row>(text: string, params?: unknown[]) => Promise<T[]>

let q: Query
let disconnect: () => Promise<void>
let transaction: <T>(run: (query: Query) => Promise<T>) => Promise<T>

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
    console.log('[db] pglite (local dev)')
  }
  await migrate()
  return q
}

export const db: Query = (text, params) => q(text, params)
export const dbTransaction = <T>(run: (query: Query) => Promise<T>) => transaction(run)
export let dbKind: 'postgres' | 'pglite' = 'pglite'
export const closeDb = () => disconnect()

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
  ]
  for (const s of stmts) await q(s)
  await migrateSessionTokens()
}
