import { timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'
import type { Context } from 'hono'
import { getConnInfo } from '@hono/node-server/conninfo'

function asIp(value?: string) {
  const address = value?.trim().toLowerCase().replace(/^::ffff:(?=\d)/, '')
  return address && isIP(address) ? address : undefined
}

export function clientAddress(c: Context) {
  let peer: string | undefined
  if (c.env) peer = asIp(getConnInfo(c).remote.address)
  if (!peer) return 'unknown'

  const trusted = (process.env.MONIFY_TRUSTED_PROXY_IPS ?? '').split(',').map(asIp)
  if (!trusted.includes(peer)) return peer

  const chain = c.req.header('x-forwarded-for')?.split(',').map(asIp)
  if (!chain?.length || chain.includes(undefined)) return peer
  // A trusted proxy appends the address it received the connection from.
  for (let i = chain.length - 1; i >= 0; i--) {
    const address = chain[i]
    if (address && !trusted.includes(address)) return address
  }
  return peer
}

export function loginLimiter(maxClients = 4096, limit = 10, windowMs = 60_000) {
  const buckets = new Map<string, { count: number; until: number }>()
  let sweep = 0
  const overflow = { count: 0, until: 0 }

  return (ip: string, now = Date.now()) => {
    if (now >= sweep) {
      for (const [key, bucket] of buckets) if (now >= bucket.until) buckets.delete(key)
      sweep = now + windowMs
    }
    let bucket = buckets.get(ip)
    if (!bucket) {
      bucket = buckets.size < maxClients ? { count: 0, until: now + windowMs } : overflow
      if (bucket !== overflow) buckets.set(ip, bucket)
    }
    if (now >= bucket.until) {
      bucket.until = now + windowMs
      bucket.count = 0
    }
    if (bucket.count >= limit) return Math.ceil((bucket.until - now) / 1000)
    bucket.count++
    return 0
  }
}

export function authorizesCron(header: string | undefined, secret: string) {
  if (!header?.startsWith('Bearer ') || !secret) return false
  const supplied = Buffer.from(header.slice('Bearer '.length))
  const expected = Buffer.from(secret)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}
