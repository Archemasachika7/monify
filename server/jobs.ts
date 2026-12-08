// Background work for an always-on server (a VPS). On a host that sleeps when idle these still run while it
// is awake, and the lazy matching on reads plus /api/cron/match cover the rest.
//  - every 15 s: fill open limit and AMO orders whose price was reached
//  - every hour: delete chat older than 7 days, "seen" marks older than 30 days, old rate windows and sessions
// With Postgres, each run holds a transaction lock, so two app instances never do the same job at once.
import { db, dbKind, dbTransaction } from './db'
import { matchOpen } from './trading'
import { purgeRateBuckets } from './rateLimit'

const LOCKS = { match: 7_401, purge: 7_402 } as const
type Job = keyof typeof LOCKS
const lastRun: Record<Job, { at: string | null; ok: boolean; note?: string }> = {
  match: { at: null, ok: true },
  purge: { at: null, ok: true },
}
export const jobStatus = () => structuredClone(lastRun)

async function once(job: Job, run: () => Promise<string | void>) {
  try {
    let note: string | void = 'skipped: another instance has it'
    if (dbKind === 'pglite') note = await run()
    else await dbTransaction(async (tx) => {
      const [{ ok }] = await tx<{ ok: boolean }>('SELECT pg_try_advisory_xact_lock($1) AS ok', [LOCKS[job]])
      if (ok) note = await run()
    })
    lastRun[job] = { at: new Date().toISOString(), ok: true, ...(note ? { note } : {}) }
  } catch (e) {
    lastRun[job] = { at: new Date().toISOString(), ok: false, note: (e as Error).message.slice(0, 200) }
    console.error(`[jobs] ${job}:`, (e as Error).message)
  }
}

export async function matchAll() {
  const users = await db<{ user_id: number }>(`SELECT DISTINCT user_id FROM orders WHERE status='OPEN' LIMIT 5000`)
  for (const u of users) await matchOpen(u.user_id).catch(() => {})
  return `${users.length} accounts checked`
}

export async function purge() {
  const chat = await db(`DELETE FROM chat_messages WHERE created_at < now() - interval '7 days' RETURNING id`)
  const views = await db(`DELETE FROM post_views WHERE seen_at < now() - interval '30 days' RETURNING post_id`)
  await purgeRateBuckets()
  await db(`DELETE FROM sessions WHERE expires_at < now()`)
  return `${chat.length} chat messages, ${views.length} seen marks removed`
}

/** Starts the loops. Returns a function that stops them, for a clean shutdown. */
export function startJobs() {
  const timers = [
    setInterval(() => once('match', matchAll), 15_000),
    setInterval(() => once('purge', purge), 60 * 60_000),
  ]
  setTimeout(() => once('purge', purge), 30_000)
  return () => timers.forEach(clearInterval)
}
