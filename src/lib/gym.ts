// Shared helpers for the Quant Gym drills: seeded randomness, answer parsing, personal bests.

/** Small seeded PRNG (mulberry32) so a "market" or a run can be replayed. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const newSeed = () => Math.floor(Math.random() * 2 ** 31)
export const die = (r: () => number) => 1 + Math.floor(r() * 6)
export const randInt = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
/** Standard normal via Box–Muller. */
export function normal(r: () => number) {
  const u = Math.max(r(), 1e-12)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r())
}

/** Parses "1/3", "0.333", "33%", "1,000" into a number; null if it is not one. */
export function parseAnswer(raw: string): number | null {
  const s = raw.trim().replace(/,/g, '')
  if (!s) return null
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/)
  if (frac) return Number(frac[2]) === 0 ? null : Number(frac[1]) / Number(frac[2])
  const pctM = s.match(/^(-?\d+(?:\.\d+)?)\s*%$/)
  if (pctM) return Number(pctM[1]) / 100
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}
/** Close enough: within 1% of the answer, or 0.005 absolute for small answers. */
export const closeTo = (got: number, want: number) => Math.abs(got - want) <= Math.max(0.005, Math.abs(want) * 0.01)

// Personal bests and progress, kept on this device only.
const PREFIX = 'monify.gym.'
export function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(PREFIX + key); return v == null ? fallback : (JSON.parse(v) as T) } catch { return fallback }
}
export function save(key: string, value: unknown) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)) } catch { /* private mode: progress just isn't kept */ }
}
