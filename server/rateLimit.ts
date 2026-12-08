// Rate limits kept in Postgres, so they survive restarts and hold across more than one app instance.
// A fixed window per key: the first request opens the window, and the count resets when it ends.
import { db } from './db'

/** Returns a check that gives 0 when the request may go ahead, or the seconds to wait. */
export function dbLimiter(name: string, limit: number, windowMs: number) {
  const seconds = windowMs / 1000
  return async (key: string): Promise<number> => {
    const [row] = await db<{ count: number; wait: number }>(
      `INSERT INTO rate_buckets AS b (key, window_start, count) VALUES ($1, now(), 1)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN b.window_start <= now() - make_interval(secs => $2::double precision) THEN 1 ELSE b.count + 1 END,
         window_start = CASE WHEN b.window_start <= now() - make_interval(secs => $2::double precision) THEN now() ELSE b.window_start END
       RETURNING count, ceil(extract(epoch FROM b.window_start + make_interval(secs => $2::double precision) - now()))::int AS wait`,
      [`${name}:${key}`, seconds])
    return Number(row.count) > limit ? Math.max(1, Number(row.wait)) : 0
  }
}

/** Old windows are deleted by the nightly job. */
export const purgeRateBuckets = () => db(`DELETE FROM rate_buckets WHERE window_start < now() - interval '2 days'`)
