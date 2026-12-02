// IPO listing-gain / GMP estimator.
// A transparent heuristic, NOT a fitted model and NOT a real grey-market quote.
// It encodes what Indian IPO studies agree on: subscription demand (QIB > NII > retail)
// explains most of the listing pop, market mood adds to it, and very large issues pop less.
export interface IpoInput {
  price: number        // upper price band, ₹
  lot: number          // shares per lot
  sizeCr: number       // issue size, ₹ crore
  sme: boolean
  qib: number          // subscription, times
  nii: number
  retail: number
  mood1m: number       // NIFTY 50 % change over the last month
}

export interface Factor { label: string; value: number }
export interface IpoEstimate { gainPct: number; low: number; high: number; gmp: number; listPrice: number; perLot: number; signal: 'Strong' | 'Moderate' | 'Weak' | 'Risky'; factors: Factor[] }

const ln1p = (x: number) => Math.log(1 + Math.max(0, x))

export function estimate(i: IpoInput): IpoEstimate {
  const factors: Factor[] = [
    { label: 'Base (unsubscribed issues tend to list flat-to-down)', value: -6 },
    { label: `QIB demand (${i.qib}x)`, value: 4.2 * ln1p(i.qib) },
    { label: `NII / HNI demand (${i.nii}x)`, value: 2.8 * ln1p(i.nii) },
    { label: `Retail demand (${i.retail}x)`, value: 1.2 * ln1p(i.retail) },
    { label: `Market mood (NIFTY ${i.mood1m >= 0 ? '+' : ''}${i.mood1m.toFixed(1)}% in 1M)`, value: Math.max(-6, Math.min(6, 0.8 * i.mood1m)) },
    { label: `Issue size (₹${i.sizeCr.toLocaleString('en-IN')} Cr)`, value: i.sizeCr > 0 ? Math.max(-6, Math.min(4, -1.6 * Math.log(i.sizeCr / 500))) : 0 },
  ]
  let gain = factors.reduce((s, f) => s + f.value, 0)
  if (i.sme) { factors.push({ label: 'SME board (thin float, bigger swings)', value: gain * 0.35 }); gain *= 1.35 }
  const limited = Math.max(-30, Math.min(150, gain))
  if (limited !== gain) factors.push({ label: 'Limit (estimates stay between -30% and +150%)', value: limited - gain })
  gain = limited
  const band = 7 + Math.abs(gain) * (i.sme ? 0.45 : 0.3)
  const gmp = (i.price * gain) / 100
  const signal = gain >= 30 ? 'Strong' : gain >= 12 ? 'Moderate' : gain >= 0 ? 'Weak' : 'Risky'
  return { gainPct: gain, low: gain - band, high: gain + band, gmp, listPrice: i.price + gmp, perLot: gmp * i.lot, signal, factors }
}
