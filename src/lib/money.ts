// Currency-aware formatting for the trading app (₹ uses Indian grouping: 10,00,000).
export const sym = (cur: string) => (cur === 'INR' ? '₹' : cur === 'USD' ? '$' : '')
const loc = (cur: string) => (cur === 'INR' ? 'en-IN' : 'en-US')

export function fmt(v: number | null | undefined, cur = 'INR', digits = 2) {
  if (v == null || !Number.isFinite(v)) return '—'
  return `${v < 0 ? '−' : ''}${sym(cur)}${Math.abs(v).toLocaleString(loc(cur), { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

export function fmtSigned(v: number, cur = 'INR', digits = 2) {
  return `${v >= 0 ? '+' : '−'}${sym(cur)}${Math.abs(v).toLocaleString(loc(cur), { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

export const pct = (v: number, digits = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}%`
export const tone = (v: number) => (v > 0 ? 'text-up' : v < 0 ? 'text-down' : 'text-muted')

export function compactNum(v: number | null | undefined, cur = 'INR') {
  if (v == null) return '—'
  if (cur === 'INR') {
    if (v >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`
    if (v >= 1e5) return `${(v / 1e5).toFixed(2)} L`
  } else {
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`
  }
  return v.toLocaleString(loc(cur))
}

// Short display ticker: RELIANCE.NS → RELIANCE, ^NSEI stays.
export const ticker = (s: string) => s.replace(/\.(NS|BO)$/, '')
export const exch = (s: string, exchange?: string) =>
  s.endsWith('.NS') ? 'NSE' : s.endsWith('.BO') ? 'BSE' : exchange?.replace(/GS|GM|CM$/, '') || 'US'
