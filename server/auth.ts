import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { db } from './db'

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>
export const COOKIE = 'monify_session'
const DAYS = 30
export const sessionHash = (token: string) => `sha256:${createHash('sha256').update(token).digest('hex')}`

export async function hashPassword(pw: string) {
  const salt = randomBytes(16)
  const key = await scrypt(pw, salt, 64)
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`
}

export async function verifyPassword(pw: string, stored: string) {
  const [, saltHex, keyHex] = stored.split('$')
  if (!saltHex || !keyHex) return false
  const key = await scrypt(pw, Buffer.from(saltHex, 'hex'), 64)
  const want = Buffer.from(keyHex, 'hex')
  return want.length === key.length && timingSafeEqual(want, key)
}

export async function startSession(c: Context, userId: number) {
  const token = randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + DAYS * 864e5)
  await db('INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)', [sessionHash(token), userId, expires.toISOString()])
  setCookie(c, COOKIE, token, {
    httpOnly: true, sameSite: 'Lax', path: '/', expires,
    secure: process.env.NODE_ENV === 'production',
  })
}

export async function endSession(c: Context) {
  const token = getCookie(c, COOKIE)
  if (token) await db('DELETE FROM sessions WHERE token = $1', [sessionHash(token)])
  deleteCookie(c, COOKIE, { path: '/' })
}

export interface User { id: number; email: string; name: string; created_at: string; handle: string | null; avatar_at: string | null }

export async function currentUser(c: Context): Promise<User | null> {
  const token = getCookie(c, COOKIE)
  if (!token) return null
  const rows = await db<User>(
    `SELECT u.id, u.email, u.name, u.created_at, u.handle, u.avatar_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > now()`, [sessionHash(token)])
  return rows[0] ?? null
}

export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200
