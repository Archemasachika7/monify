// Paper-trading engine. Real live prices, virtual money.
// The host scales to zero (no background workers), so pending orders are matched lazily:
// every time a user's portfolio/orders are read, open orders are re-checked against live quotes.
import { db, dbTransaction } from './db'
import { normSymbol, quote, quotes, type Quote } from './market'

export const START_CASH: Record<string, number> = { INR: 1_000_000, USD: 10_000 }
export const DEFAULT_WATCHLIST = [
  ['RELIANCE.NS', 'Reliance Industries'], ['TCS.NS', 'Tata Consultancy Services'], ['HDFCBANK.NS', 'HDFC Bank'],
  ['INFY.NS', 'Infosys'], ['AAPL', 'Apple Inc.'], ['NVDA', 'NVIDIA Corporation'], ['MSFT', 'Microsoft Corporation'],
]

export class TradeError extends Error {}
export class OrderConflict extends TradeError {}

// Approximate delivery-trade charges. India: STT 0.1% both sides, exchange 0.00297%, SEBI, GST on fees,
// stamp duty 0.015% on buys, DP charge on sells; zero brokerage. US: zero commission, tiny SEC fee on sells.
export function charges(currency: string, side: string, value: number) {
  if (currency === 'INR') {
    const stt = value * 0.001
    const exch = value * 0.0000297
    const sebi = value * 0.000001
    const gst = (exch + sebi) * 0.18
    const stamp = side === 'BUY' ? value * 0.00015 : 0
    const dp = side === 'SELL' ? 15.93 : 0
    return round(stt + exch + sebi + gst + stamp + dp)
  }
  return side === 'SELL' ? round(value * 0.0000278) : 0
}
const round = (v: number) => Math.round(v * 100) / 100

// One matching pass per user at a time (single instance host), so cash can't be double-spent.
const locks = new Map<number, Promise<unknown>>()
export function withUser<T>(userId: number, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(userId) ?? Promise.resolve()
  const next = prev.catch(() => {}).then(fn)
  locks.set(userId, next)
  next.finally(() => { if (locks.get(userId) === next) locks.delete(userId) }).catch(() => {})
  return next
}

export async function setupDemo(userId: number) {
  for (const [cur, amt] of Object.entries(START_CASH)) {
    await db(`INSERT INTO accounts (user_id, currency, cash, start_cash) VALUES ($1,$2,$3,$3)
              ON CONFLICT (user_id, currency) DO UPDATE SET cash = EXCLUDED.cash, start_cash = EXCLUDED.start_cash`, [userId, cur, amt])
  }
  for (const [s, n] of DEFAULT_WATCHLIST) {
    await db('INSERT INTO watchlist (user_id, symbol, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, s, n])
  }
}

export async function resetDemo(userId: number) {
  return withUser(userId, async () => {
    await db('DELETE FROM orders WHERE user_id = $1', [userId])
    await db('DELETE FROM holdings WHERE user_id = $1', [userId])
    await setupDemo(userId)
  })
}

interface OrderRow { id: number; symbol: string; name: string; currency: string; side: string; type: string; qty: number; limit_price: number | null; status: string; source: string }

export interface PlaceInput { symbol: string; side: 'BUY' | 'SELL'; type: 'MARKET' | 'LIMIT'; qty: number; limitPrice?: number | null; source?: string; clientId?: string }

export async function placeOrder(userId: number, inp: PlaceInput) {
  const side = inp.side === 'SELL' ? 'SELL' : 'BUY'
  const type = inp.type === 'LIMIT' ? 'LIMIT' : 'MARKET'
  const symbol = normSymbol(inp.symbol)
  const source = inp.source === 'script' || inp.source === 'mcp' ? inp.source : 'manual'
  const qty = Math.floor(Number(inp.qty))
  if (!Number.isFinite(qty) || qty < 1 || qty > 1_000_000) throw new TradeError('Quantity must be a whole number from 1 to 10,00,000.')
  const limit = type === 'LIMIT' ? Number(inp.limitPrice) : null
  if (limit !== null && (!Number.isFinite(limit) || limit <= 0)) throw new TradeError('Enter a limit price above 0.')

  const findEarlier = async () => {
    if (!inp.clientId) return
    const [earlier] = await db<OrderRow>('SELECT * FROM orders WHERE user_id=$1 AND client_id=$2', [userId, inp.clientId])
    if (earlier && (earlier.symbol !== symbol || earlier.side !== side || earlier.type !== type || earlier.qty !== qty
      || (earlier.limit_price ?? null) !== limit || earlier.source !== source)) {
      throw new OrderConflict('This requestId was already used for a different order. Use a new one.')
    }
    return earlier
  }

  return withUser(userId, async () => {
    const earlier = await findEarlier()
    if (earlier) return earlier
    const qt = await quote(symbol).catch(() => { throw new TradeError('Could not get a live price for this symbol.') })
    if (qt.type !== 'EQUITY' && qt.type !== 'ETF') throw new TradeError('Indices cannot be traded. Pick a stock or ETF.')
    if (qt.currency !== 'INR' && qt.currency !== 'USD') throw new TradeError('Only Indian (NSE/BSE) and US stocks are supported for now.')
    const ref = limit ?? qt.price
    if (side === 'BUY') {
      const [acct] = await db<{ cash: number }>('SELECT cash FROM accounts WHERE user_id=$1 AND currency=$2', [userId, qt.currency])
      const committed = await openBuyCommitment(userId, qt.currency)
      const need = ref * qty + charges(qt.currency, 'BUY', ref * qty)
      if (!acct || acct.cash - committed < need) throw new TradeError(`Not enough ${qt.currency} cash. Needed about ${need.toFixed(2)}.`)
    } else {
      const [h] = await db<{ qty: number }>('SELECT qty FROM holdings WHERE user_id=$1 AND symbol=$2', [userId, qt.symbol])
      const [{ q: pending }] = await db<{ q: number }>(
        `SELECT COALESCE(SUM(qty),0)::int AS q FROM orders WHERE user_id=$1 AND symbol=$2 AND side='SELL' AND status='OPEN'`, [userId, qt.symbol])
      if (!h || h.qty - Number(pending) < qty) throw new TradeError('You can only sell shares you hold (no short selling in the demo).')
    }
    const [o] = await db<OrderRow>(
      `INSERT INTO orders (user_id, symbol, name, currency, side, type, qty, limit_price, status, source, note, client_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'OPEN',$9,$10,$11)
       ON CONFLICT (user_id, client_id) DO NOTHING RETURNING *`,
      [userId, qt.symbol, qt.name, qt.currency, side, type, qty, limit, source,
        qt.marketOpen ? null : 'Market closed: queued as an after-market order (AMO).', inp.clientId ?? null])
    if (!o) {
      const duplicate = await findEarlier()
      if (duplicate) return duplicate
      throw new OrderConflict('The order changed while this request was in progress. Check your orders.')
    }
    await tryFill(userId, o, qt)
    const [fresh] = await db<OrderRow>('SELECT * FROM orders WHERE id=$1', [o.id])
    return fresh
  })
}

async function openBuyCommitment(userId: number, currency: string) {
  const rows = await db<{ symbol: string; qty: number; limit_price: number | null }>(
    `SELECT symbol, qty, limit_price FROM orders WHERE user_id=$1 AND currency=$2 AND side='BUY' AND status='OPEN'`, [userId, currency])
  let sum = 0
  for (const r of rows) {
    const px = r.limit_price ?? (await quote(r.symbol).then((x) => x.price).catch(() => 0))
    sum += px * r.qty * 1.0015
  }
  return sum
}

async function tryFill(userId: number, o: OrderRow, qt: Quote) {
  if (o.status !== 'OPEN' || !qt.marketOpen) return
  const px = qt.price
  if (o.type === 'LIMIT') {
    if (o.side === 'BUY' && px > (o.limit_price ?? 0)) return
    if (o.side === 'SELL' && px < (o.limit_price ?? Infinity)) return
  }
  const value = px * o.qty
  const fee = charges(o.currency, o.side, value)
  await dbTransaction(async (query) => {
    // Another matching pass may have filled or cancelled it while this quote was being fetched.
    const [current] = await query<{ status: string }>('SELECT status FROM orders WHERE id=$1 FOR UPDATE', [o.id])
    if (current?.status !== 'OPEN') return
    const [acct] = await query<{ cash: number }>('SELECT cash FROM accounts WHERE user_id=$1 AND currency=$2 FOR UPDATE', [userId, o.currency])
    if (o.side === 'BUY') {
      if (!acct || acct.cash < value + fee) {
        await query(`UPDATE orders SET status='REJECTED', note='Not enough cash when the order tried to fill.' WHERE id=$1`, [o.id])
        return
      }
      await query('UPDATE accounts SET cash = cash - $1 WHERE user_id=$2 AND currency=$3', [value + fee, userId, o.currency])
      await query(
        `INSERT INTO holdings (user_id, symbol, name, currency, qty, avg_price) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (user_id, symbol) DO UPDATE SET
           avg_price = (holdings.avg_price * holdings.qty + EXCLUDED.avg_price * EXCLUDED.qty) / (holdings.qty + EXCLUDED.qty),
           qty = holdings.qty + EXCLUDED.qty`,
        [userId, o.symbol, o.name, o.currency, o.qty, (value + fee) / o.qty])
      await query(`UPDATE orders SET status='FILLED', fill_price=$1, charges=$2, filled_at=now(), note=NULL WHERE id=$3`, [px, fee, o.id])
      return
    }

    const [h] = await query<{ qty: number; avg_price: number }>('SELECT qty, avg_price FROM holdings WHERE user_id=$1 AND symbol=$2 FOR UPDATE', [userId, o.symbol])
    if (!h || h.qty < o.qty) {
      await query(`UPDATE orders SET status='REJECTED', note='Not enough shares when the order tried to fill.' WHERE id=$1`, [o.id])
      return
    }
    const pnl = (px - h.avg_price) * o.qty - fee
    await query('UPDATE accounts SET cash = cash + $1 WHERE user_id=$2 AND currency=$3', [value - fee, userId, o.currency])
    if (h.qty === o.qty) await query('DELETE FROM holdings WHERE user_id=$1 AND symbol=$2', [userId, o.symbol])
    else await query('UPDATE holdings SET qty = qty - $1 WHERE user_id=$2 AND symbol=$3', [o.qty, userId, o.symbol])
    await query(`UPDATE orders SET status='FILLED', fill_price=$1, charges=$2, pnl=$3, filled_at=now(), note=NULL WHERE id=$4`, [px, fee, pnl, o.id])
  })
}

// Re-check every open order for this user against live prices.
export async function matchOpen(userId: number) {
  return withUser(userId, async () => {
    const open = await db<OrderRow>(`SELECT * FROM orders WHERE user_id=$1 AND status='OPEN' ORDER BY id`, [userId])
    if (!open.length) return
    const qs = new Map((await quotes(open.map((o) => o.symbol))).map((x) => [x.symbol, x]))
    for (const o of open) {
      const qt = qs.get(o.symbol)
      if (qt) await tryFill(userId, o, qt)
    }
  })
}

export async function cancelOrder(userId: number, id: number) {
  return withUser(userId, async () => {
    const r = await db(`UPDATE orders SET status='CANCELLED', note='Cancelled by you.' WHERE id=$1 AND user_id=$2 AND status='OPEN' RETURNING id`, [id, userId])
    if (!r.length) throw new TradeError('Only open orders can be cancelled.')
  })
}

const dayIn = {
  INR: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }),
  USD: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }),
}
type RecentTrade = { symbol: string; currency: string; side: string; qty: number; fill_price: number; charges: number; filled_at: string | Date }

/**
 * The change since the last close, based only on what the account owned.
 * It is today's value, minus the value at the last close, minus money spent on buys, plus money received from sells.
 * This includes today's fees and shares that were sold today.
 */
export function changeToday(qty: number, qt: Pick<Quote, 'price' | 'prevClose' | 'time'>, currency: string, trades: RecentTrade[]) {
  const date = currency === 'INR' ? dayIn.INR : dayIn.USD
  // Before the market opens, the price and last close still belong to the last session.
  const session = date.format(qt.time * 1000)
  let before = qty, spent = 0
  for (const t of trades) {
    if (date.format(new Date(t.filled_at)) < session) continue
    const buy = t.side === 'BUY'
    before += buy ? -t.qty : t.qty
    spent += (buy ? 1 : -1) * t.fill_price * t.qty + t.charges
  }
  return qty * qt.price - before * qt.prevClose - spent
}

export async function portfolio(userId: number) {
  await matchOpen(userId)
  const accts = await db<{ currency: string; cash: number; start_cash: number }>('SELECT currency, cash, start_cash FROM accounts WHERE user_id=$1', [userId])
  const hold = await db<{ symbol: string; name: string; currency: string; qty: number; avg_price: number }>(
    'SELECT symbol, name, currency, qty, avg_price FROM holdings WHERE user_id=$1 ORDER BY symbol', [userId])
  // A price can be several days old during a long market holiday.
  const recent = await db<RecentTrade>(
    `SELECT symbol, currency, side, qty, fill_price, charges, filled_at FROM orders
     WHERE user_id=$1 AND status='FILLED' AND filled_at > now() - interval '14 days'`, [userId])
  const qs = new Map((await quotes([...hold, ...recent].map((h) => h.symbol))).map((x) => [x.symbol, x]))
  const today = (symbol: string, currency: string, qty: number) => {
    const qt = qs.get(symbol)
    return qt ? changeToday(qty, qt, currency, recent.filter((t) => t.symbol === symbol)) : 0
  }
  // Shares sold today still count, even if none are left.
  const held = new Set(hold.map((h) => h.symbol))
  const sold = new Map(recent.filter((t) => !held.has(t.symbol)).map((t) => [t.symbol, t.currency]))
  const holdings = hold.map((h) => {
    const qt = qs.get(h.symbol)
    const ltp = qt?.price ?? h.avg_price
    const invested = h.avg_price * h.qty
    const current = ltp * h.qty
    return { ...h, ltp, invested, current, pnl: current - invested, pnlPct: invested ? ((current - invested) / invested) * 100 : 0,
      dayChange: today(h.symbol, h.currency, h.qty), dayChangePct: qt?.changePct ?? 0 }
  })
  const realized = new Map((await db<{ currency: string; r: number }>(
    `SELECT currency, COALESCE(SUM(pnl),0) AS r FROM orders WHERE user_id=$1 AND status='FILLED' GROUP BY currency`, [userId]))
    .map((x) => [x.currency, Number(x.r)]))
  const funds = accts.map((a) => {
    const hs = holdings.filter((h) => h.currency === a.currency)
    const invested = hs.reduce((s, h) => s + h.invested, 0)
    const current = hs.reduce((s, h) => s + h.current, 0)
    return { currency: a.currency, cash: a.cash, startCash: a.start_cash, invested, current, netWorth: a.cash + current,
      totalPnl: a.cash + current - a.start_cash, realizedPnl: realized.get(a.currency) ?? 0,
      dayChange: hs.reduce((s, h) => s + h.dayChange, 0)
        + [...sold].reduce((s, [symbol, currency]) => s + (currency === a.currency ? today(symbol, currency, 0) : 0), 0) }
  }).sort((a, b) => (a.currency === 'INR' ? -1 : b.currency === 'INR' ? 1 : 0))
  return { funds, holdings }
}
