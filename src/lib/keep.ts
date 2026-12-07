// WHAT YOU'D ACTUALLY KEEP: Indian charges and tax on practice trades, in one place.
// Used by Holdings and script backtests. The Rust engine has the same rules in native/engine/src/keep.rs;
// tests/keep.test.ts and the Rust tests check the same cases, so change both together.
//
// Rates checked on 7 December 2026:
// - Charges: https://zerodha.com/charges (a typical discount broker; brokerage and DP fee differ by broker).
//   STT 0.1% on delivery buys and sells, 0.025% on intraday sells; NSE transaction charge 0.00307%;
//   SEBI ₹10 per crore; GST 18% on brokerage + exchange + SEBI fees; stamp duty 0.015% (delivery buy)
//   or 0.003% (intraday buy); DP ₹15.34 per stock per sell day (₹3.5 CDSL + ₹9.5 broker + ₹2.34 GST).
// - Tax: Budget 2024 rates, unchanged by Budget 2026 (business-standard.com, angelone.in, 1 Feb 2026).
//   Listed shares held 12 months or less: 20% (old section 111A). Held longer: 12.5% on gains above
//   ₹1,25,000 a financial year (old section 112A). Intraday profit is speculative business income, taxed
//   at your slab rate. 4% health and education cess on the tax. Surcharge and the 87A rebate are not counted.
// This is an estimate for practice. It is not tax advice.

import type { Order } from './api'

export const RATES = {
  checked: '2026-12-07',
  sttDelivery: 0.001,
  sttIntradaySell: 0.00025,
  exchange: 0.0000307,
  sebi: 0.000001,
  gst: 0.18,
  stampDeliveryBuy: 0.00015,
  stampIntradayBuy: 0.00003,
  dpPerSell: 15.34,
  intradayBrokeragePct: 0.0003,
  intradayBrokerageCap: 20,
  stcg: 0.2,
  ltcg: 0.125,
  ltcgExemption: 125_000,
  cess: 0.04,
  defaultSlab: 0.3,
} as const

export type Kind = 'intraday' | 'delivery'
export type Side = 'BUY' | 'SELL'
export interface Fill { symbol: string; side: Side; qty: number; price: number; time: number }
export interface KeepOptions {
  /** Income-tax slab rate for intraday profit, 0 to 0.3. Default 30%. */
  slab?: number
  /** Brokerage on delivery trades per order. Default ₹0, as at most discount brokers. */
  deliveryBrokerage?: number
}

export interface Charges { brokerage: number; stt: number; exchange: number; sebi: number; gst: number; stamp: number }
const ZERO: Charges = { brokerage: 0, stt: 0, exchange: 0, sebi: 0, gst: 0, stamp: 0 }

/** Charges on one side of one trade, before the DP fee (which is per stock per sell day). */
export function tradeCharges(kind: Kind, side: Side, value: number, opts: KeepOptions = {}): Charges {
  const brokerage = kind === 'intraday'
    ? Math.min(RATES.intradayBrokerageCap, value * RATES.intradayBrokeragePct)
    : opts.deliveryBrokerage ?? 0
  const stt = kind === 'delivery' ? value * RATES.sttDelivery : side === 'SELL' ? value * RATES.sttIntradaySell : 0
  const exchange = value * RATES.exchange
  const sebi = value * RATES.sebi
  const gst = (brokerage + exchange + sebi) * RATES.gst
  const stamp = side === 'BUY' ? value * (kind === 'delivery' ? RATES.stampDeliveryBuy : RATES.stampIntradayBuy) : 0
  return { brokerage, stt, exchange, sebi, gst, stamp }
}

const add = (a: Charges, b: Charges): Charges => ({
  brokerage: a.brokerage + b.brokerage, stt: a.stt + b.stt, exchange: a.exchange + b.exchange,
  sebi: a.sebi + b.sebi, gst: a.gst + b.gst, stamp: a.stamp + b.stamp,
})
const sum = (c: Charges) => c.brokerage + c.stt + c.exchange + c.sebi + c.gst + c.stamp

const IST = 5.5 * 3600_000
/** Calendar day in India, as yyyy-mm-dd. */
export const istDay = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10)
/** Financial year (April to March) that a time falls in, as "2026-27". */
export function financialYear(ms: number) {
  const d = new Date(ms + IST), y = d.getUTCFullYear(), start = d.getUTCMonth() >= 3 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}
/** Long term means held for more than 12 months: sold after the same date one year later. */
export function isLongTerm(buy: number, sell: number) {
  const b = new Date(buy + IST), s = new Date(sell + IST)
  const anniversary = Date.UTC(b.getUTCFullYear() + 1, b.getUTCMonth(), b.getUTCDate())
  return Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()) > anniversary
}

export type Bucket = 'intraday' | 'short' | 'long'
export interface Sale { symbol: string; bucket: Bucket; qty: number; buy: number; sell: number; boughtAt: number; soldAt: number; gross: number; charges: number; stt: number }
export interface Line { key: string; label: string; amount: number; why: string }
export interface KeepResult {
  sales: Sale[]
  gross: number
  charges: Line[]
  tax: Line[]
  chargesTotal: number
  taxTotal: number
  kept: number
  /** Losses that tax law lets you carry forward, which this estimate does not use. */
  unusedLoss: number
}

/**
 * Matches sells to earlier buys first in, first out, then works out charges and tax.
 * A sell on the same Indian day as its buy is intraday; otherwise delivery, short or long term by holding time.
 * Only sold shares count: charges on buys that are still held are left out.
 */
export function keep(fills: Fill[], opts: KeepOptions = {}): KeepResult {
  const slab = Math.min(0.3, Math.max(0, opts.slab ?? RATES.defaultSlab))
  const lots = new Map<string, { qty: number; price: number; time: number }[]>()
  const sales: Sale[] = []
  let all = { ...ZERO }
  const sorted = [...fills].filter((f) => f.qty > 0 && f.price > 0).sort((a, b) => a.time - b.time)

  for (const f of sorted) {
    const queue = lots.get(f.symbol) ?? []
    lots.set(f.symbol, queue)
    if (f.side === 'BUY') { queue.push({ qty: f.qty, price: f.price, time: f.time }); continue }
    let left = f.qty
    while (left > 0 && queue.length) {
      const lot = queue[0], qty = Math.min(left, lot.qty)
      const intraday = istDay(lot.time) === istDay(f.time)
      const kind: Kind = intraday ? 'intraday' : 'delivery'
      const c = add(tradeCharges(kind, 'BUY', qty * lot.price, opts), tradeCharges(kind, 'SELL', qty * f.price, opts))
      all = add(all, c)
      sales.push({
        symbol: f.symbol, bucket: intraday ? 'intraday' : isLongTerm(lot.time, f.time) ? 'long' : 'short', qty,
        buy: lot.price, sell: f.price, boughtAt: lot.time, soldAt: f.time, gross: qty * (f.price - lot.price), charges: sum(c), stt: c.stt,
      })
      lot.qty -= qty; left -= qty
      if (!lot.qty) queue.shift()
    }
  }

  // DP fee: once per stock per day when delivery shares leave the demat account, shared by quantity.
  const dpKey = (s: Sale) => `${s.symbol}|${istDay(s.soldAt)}`
  const dpQty = new Map<string, number>()
  for (const s of sales) if (s.bucket !== 'intraday') dpQty.set(dpKey(s), (dpQty.get(dpKey(s)) ?? 0) + s.qty)
  for (const s of sales) if (s.bucket !== 'intraday') s.charges += RATES.dpPerSell * s.qty / dpQty.get(dpKey(s))!
  const dpTotal = dpQty.size * RATES.dpPerSell

  // Tax, financial year by financial year. Capital gains may deduct costs except STT; business income deducts all.
  const years = new Map<string, Record<Bucket, number>>()
  for (const s of sales) {
    const fy = financialYear(s.soldAt)
    const y = years.get(fy) ?? { intraday: 0, short: 0, long: 0 }
    y[s.bucket] += s.bucket === 'intraday' ? s.gross - s.charges : s.gross - (s.charges - s.stt)
    years.set(fy, y)
  }
  let spec = 0, stcg = 0, ltcg = 0, exempt = 0, unusedLoss = 0
  for (const y of years.values()) {
    // Speculative losses can only be set off against speculative profit.
    if (y.intraday > 0) spec += y.intraday * slab; else unusedLoss -= y.intraday
    // A short-term loss can reduce long-term gains; a long-term loss cannot reduce short-term gains.
    let st = y.short, lt = y.long
    if (st < 0 && lt > 0) { const used = Math.min(-st, lt); lt -= used; st += used }
    if (st < 0) { unusedLoss -= st; st = 0 }
    if (lt < 0) { unusedLoss -= lt; lt = 0 }
    stcg += st * RATES.stcg
    const free = Math.min(lt, RATES.ltcgExemption)
    exempt += free
    ltcg += (lt - free) * RATES.ltcg
  }
  const cess = (spec + stcg + ltcg) * RATES.cess

  const gross = sales.reduce((t, s) => t + s.gross, 0)
  const charges: Line[] = [
    { key: 'brokerage', label: 'Brokerage', amount: all.brokerage, why: 'Your broker’s fee: ₹0 on delivery and up to ₹20 an order intraday at most discount brokers.' },
    { key: 'stt', label: 'Securities transaction tax (STT)', amount: all.stt, why: '0.1% on delivery buys and sells, 0.025% on intraday sells. It can’t be deducted from capital gains.' },
    { key: 'exchange', label: 'Exchange transaction charge', amount: all.exchange, why: 'NSE’s fee: 0.00307% of the trade value on each side.' },
    { key: 'sebi', label: 'SEBI fee', amount: all.sebi, why: 'The market regulator’s fee: ₹10 per crore traded.' },
    { key: 'gst', label: 'GST', amount: all.gst, why: '18% on brokerage, exchange and SEBI fees.' },
    { key: 'stamp', label: 'Stamp duty', amount: all.stamp, why: 'Paid on buys only: 0.015% for delivery, 0.003% for intraday.' },
    { key: 'dp', label: 'DP charge', amount: dpTotal, why: `About ₹${RATES.dpPerSell} each day delivery shares of a stock leave your demat account.` },
  ]
  const tax: Line[] = [
    { key: 'intraday', label: 'Tax on intraday profit', amount: spec, why: `Intraday profit is speculative business income, taxed at your slab rate (${Math.round(slab * 100)}% here).` },
    { key: 'stcg', label: 'Short-term capital gains tax', amount: stcg, why: '20% on gains from shares held 12 months or less.' },
    { key: 'ltcg', label: 'Long-term capital gains tax', amount: ltcg, why: `12.5% on gains from shares held over 12 months, after the first ₹1,25,000 a year${exempt > 0 ? ` (₹${Math.round(exempt).toLocaleString('en-IN')} was tax-free here)` : ''}.` },
    { key: 'cess', label: 'Health and education cess', amount: cess, why: '4% on top of the income tax above.' },
  ]
  const chargesTotal = charges.reduce((t, l) => t + l.amount, 0)
  const taxTotal = tax.reduce((t, l) => t + l.amount, 0)
  return { sales, gross, charges, tax, chargesTotal, taxTotal, kept: gross - chargesTotal - taxTotal, unusedLoss }
}

/** Filled Indian orders as fills for keep(). Other currencies are left out: their tax rules differ. */
export function ordersToFills(orders: Pick<Order, 'status' | 'currency' | 'fill_price' | 'filled_at' | 'symbol' | 'side' | 'qty'>[]): Fill[] {
  return orders
    .filter((o) => o.status === 'FILLED' && o.currency === 'INR' && o.fill_price && o.filled_at)
    .map((o) => ({ symbol: o.symbol, side: o.side, qty: o.qty, price: o.fill_price!, time: Date.parse(o.filled_at!) }))
}
