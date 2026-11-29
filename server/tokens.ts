// API tokens for the MCP server. A token is shown once; only its SHA-256 hash is stored.
// A plain hash is enough here because each token carries 256 random bits and cannot be guessed offline.
import { createHash, randomBytes } from 'node:crypto'
import { db } from './db'
import { withUser } from './trading'

export const SCOPES = ['read', 'watchlist', 'paper'] as const
export type Scope = typeof SCOPES[number]
export type McpMode = 'off' | 'read' | 'paper'

/**
 * MONIFY_MCP=read allows research, portfolio and watchlist tools. MONIFY_MCP=paper also allows demo orders.
 * Off by default: it shares price data with outside apps, and SEBI warns against public paper trading on
 * listed-company prices. See "Decision needed" in FEATURE_PLAN.md before enabling it on a public server.
 */
export function mcpMode(value = process.env.MONIFY_MCP): McpMode {
  return value === 'read' || value === 'paper' ? value : 'off'
}

export class TokenError extends Error {}
export interface TokenRow { id: number; name: string; hint: string; scopes: Scope[]; created_at: string; expires_at: string; last_used_at: string | null }
export interface TokenUser { tokenId: number; userId: number; scopes: Scope[] }

const MAX_TOKENS = 10
const LIFETIMES = [7, 30, 90]
const FORMAT = /^Bearer (mfy_[A-Za-z0-9_-]{43})$/i
const COLUMNS = 'id, name, hint, scopes, created_at, expires_at, last_used_at'

const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const parseScopes = (value: string) => SCOPES.filter((scope) => value.split(',').includes(scope))
const toRow = (row: Omit<TokenRow, 'scopes'> & { scopes: string }): TokenRow => ({ ...row, scopes: parseScopes(row.scopes) })

export async function createToken(userId: number, input: { name?: unknown; scopes?: unknown; days?: unknown }, mode = mcpMode()) {
  if (mode === 'off') throw new TokenError('AI connections are turned off on this server.')
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name || name.length > 60) throw new TokenError('Enter a token name of up to 60 characters.')
  const wanted = Array.isArray(input.scopes) ? input.scopes : []
  if (wanted.some((scope) => !SCOPES.includes(scope as Scope))) throw new TokenError('Choose only the listed permissions.')
  if (wanted.includes('paper') && mode !== 'paper') throw new TokenError('Demo trading through AI is turned off on this server.')
  const days = Number(input.days)
  if (!LIFETIMES.includes(days)) throw new TokenError('Choose an expiry of 7, 30 or 90 days.')
  const scopes = SCOPES.filter((scope) => scope === 'read' || wanted.includes(scope))

  // One at a time per user, so parallel requests cannot pass the limit.
  return withUser(userId, async () => {
    await db('DELETE FROM api_tokens WHERE user_id=$1 AND expires_at <= now()', [userId])
    const [{ n }] = await db<{ n: number }>('SELECT COUNT(*)::int AS n FROM api_tokens WHERE user_id=$1', [userId])
    if (Number(n) >= MAX_TOKENS) throw new TokenError(`You can have up to ${MAX_TOKENS} tokens. Revoke one first.`)
    const token = `mfy_${randomBytes(32).toString('base64url')}`
    const [row] = await db<Parameters<typeof toRow>[0]>(
      `INSERT INTO api_tokens (user_id, name, token_hash, hint, scopes, expires_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${COLUMNS}`,
      [userId, name, hash(token), token.slice(-4), scopes.join(','), new Date(Date.now() + days * 864e5).toISOString()])
    return { token, item: toRow(row) }
  })
}

export async function listTokens(userId: number) {
  const rows = await db<Parameters<typeof toRow>[0]>(
    `SELECT ${COLUMNS} FROM api_tokens WHERE user_id=$1 AND expires_at > now() ORDER BY id DESC`, [userId])
  return rows.map(toRow)
}

export async function revokeToken(userId: number, id: number) {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) return false
  return (await db('DELETE FROM api_tokens WHERE id=$1 AND user_id=$2 RETURNING id', [id, userId])).length > 0
}

/** Accepts only an Authorization header. Cookies and URL parameters never authenticate MCP requests. */
export async function verifyToken(header: string | undefined): Promise<TokenUser | null> {
  const token = FORMAT.exec(header ?? '')?.[1]
  if (!token) return null
  const [row] = await db<{ id: number; user_id: number; scopes: string }>(
    'SELECT id, user_id, scopes FROM api_tokens WHERE token_hash=$1 AND expires_at > now()', [hash(token)])
  if (!row) return null
  await db(`UPDATE api_tokens SET last_used_at=now() WHERE id=$1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`, [row.id])
  return { tokenId: row.id, userId: row.user_id, scopes: parseScopes(row.scopes) }
}
