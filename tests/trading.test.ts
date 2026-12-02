import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { closeDb, db, initDb } from '../server/db'
import { cancelOrder, changeToday, charges, matchOpen, placeOrder, portfolio, resetDemo, setupDemo, START_CASH } from '../server/trading'
import { rng } from '../src/lib/gym'

// The app's money logic, checked against separate calculations. All prices are made up.
const realFetch = globalThis.fetch
const realNow = Date.now
const dataDir = mkdtempSync(join(tmpdir(), 'monify-trading-test-'))
const prices = new Map<string, number>()
let open = true
let clock = realNow()
let userId = 0
let people = 0

/** Moves past the 8-second price cache, so the next request sees the new price. */
const setPrice = (symbol: string, price: number) => { prices.set(symbol, price); clock += 9000 }
const setOpen = (value: boolean) => { open = value; clock += 9000 }
const near = (actual: number, expected: number, what: string) =>
  assert.ok(Math.abs(actual - expected) < 0.01, `${what}: got ${actual}, expected ${expected}`)
const fund = async (currency: string) => (await portfolio(userId)).funds.find((item) => item.currency === currency)!

before(async () => {
  delete process.env.DATABASE_URL
  for (const name of ['ANGEL_ONE_API_KEY', 'ANGEL_ONE_JWT', 'ALPACA_API_KEY_ID', 'ALPACA_API_SECRET_KEY', 'MONIFY_FORCE_OPEN']) delete process.env[name]
  process.env.PGLITE_DIR = join(dataDir, 'db')
  Date.now = () => clock
  globalThis.fetch = async (input) => {
    const url = new URL(String(input))
    assert.equal(url.hostname, 'query1.finance.yahoo.com')
    const symbol = decodeURIComponent(url.pathname.split('/').pop()!)
    const price = prices.get(symbol)
    if (!price) return Response.json({ chart: { result: null } })
    const now = clock / 1000
    return Response.json({ chart: { result: [{ meta: {
      currency: symbol.endsWith('.NS') ? 'INR' : 'USD', instrumentType: symbol.startsWith('^') ? 'INDEX' : 'EQUITY',
      regularMarketPrice: price, previousClose: 100, regularMarketTime: now,
      currentTradingPeriod: { regular: open ? { start: now - 60, end: now + 60 } : { start: now - 120, end: now - 60 } },
    } }] } })
  }
  await initDb()
})
beforeEach(async () => {
  open = true
  const [user] = await db<{ id: number }>('INSERT INTO users (email, name, pass_hash) VALUES ($1, $2, $3) RETURNING id', [`money${++people}@example.test`, 'Test', 'unused'])
  userId = user.id
  await setupDemo(userId)
})
after(async () => {
  globalThis.fetch = realFetch
  Date.now = realNow
  await closeDb()
  assert.equal(dirname(resolve(dataDir)), resolve(tmpdir()))
  rmSync(dataDir, { recursive: true, force: true })
})

test('charges match a separate calculation', () => {
  // Rs 1,00,000: 100 STT, 2.97 exchange, 0.10 SEBI, 0.5526 GST, then 15 stamp duty (buy) or 15.93 DP charge (sell).
  assert.equal(charges('INR', 'BUY', 100_000), 118.62)
  assert.equal(charges('INR', 'SELL', 100_000), 119.55)
  assert.equal(charges('USD', 'BUY', 10_000), 0)
  assert.equal(charges('USD', 'SELL', 10_000), 0.28)
})

test('300 random trades match separate cash, cost and profit calculations', async () => {
  const random = rng(20261201)
  const symbols = ['AAA.NS', 'BBB.NS', 'CCC.NS']
  const own = new Map(symbols.map((symbol) => [symbol, { qty: 0, cost: 0 }]))
  let cash = START_CASH.INR, realized = 0, fills = 0, refused = 0
  for (const symbol of symbols) setPrice(symbol, 100)
  for (let i = 0; i < 300; i++) {
    const symbol = symbols[Math.floor(random() * symbols.length)]
    const held = own.get(symbol)!
    const price = Math.round((50 + random() * 150) * 100) / 100
    setPrice(symbol, price)
    const side = random() < 0.55 ? 'BUY' as const : 'SELL' as const
    const qty = 1 + Math.floor(random() * 1500)
    const value = price * qty
    const fee = charges('INR', side, value)
    const allowed = side === 'BUY' ? cash >= value + fee : held.qty >= qty
    if (!allowed) {
      await assert.rejects(placeOrder(userId, { symbol, side, type: 'MARKET', qty }))
      refused++
      continue
    }
    const order = await placeOrder(userId, { symbol, side, type: 'MARKET', qty })
    assert.equal(order.status, 'FILLED')
    if (side === 'BUY') {
      cash -= value + fee
      held.qty += qty
      held.cost += value + fee
    } else {
      const sold = held.cost * qty / held.qty
      cash += value - fee
      realized += value - fee - sold
      held.cost -= sold
      held.qty -= qty
    }
    fills++
  }
  assert.ok(fills > 100 && refused > 20, `fills ${fills}, refused ${refused}`)
  const result = await portfolio(userId)
  const inr = result.funds.find((item) => item.currency === 'INR')!
  near(inr.cash, cash, 'cash')
  near(inr.realizedPnl, realized, 'realized profit')
  for (const [symbol, held] of own) {
    const row = result.holdings.find((item) => item.symbol === symbol)
    assert.equal(row?.qty ?? 0, held.qty)
    if (row) near(row.invested, held.cost, `${symbol} cost`)
  }
  // Total profit must equal realized profit plus unrealized profit.
  near(inr.totalPnl, inr.realizedPnl + inr.current - inr.invested, 'total profit')
  assert.equal(result.funds.find((item) => item.currency === 'USD')!.cash, START_CASH.USD)
})

test('limit orders fill only at the limit price or better, and wait their turn', async () => {
  setPrice('LIMIT.NS', 100)
  const buy = await placeOrder(userId, { symbol: 'LIMIT.NS', side: 'BUY', type: 'LIMIT', qty: 10, limitPrice: 95 })
  assert.equal(buy.status, 'OPEN')
  setPrice('LIMIT.NS', 95.01)
  await matchOpen(userId)
  assert.equal((await portfolio(userId)).holdings.length, 0)
  setPrice('LIMIT.NS', 94)
  const bought = (await portfolio(userId)).holdings[0]
  near(bought.avg_price, 94 + charges('INR', 'BUY', 940) / 10, 'average cost')

  const sell = await placeOrder(userId, { symbol: 'LIMIT.NS', side: 'SELL', type: 'LIMIT', qty: 10, limitPrice: 110 })
  assert.equal(sell.status, 'OPEN')
  await assert.rejects(placeOrder(userId, { symbol: 'LIMIT.NS', side: 'SELL', type: 'MARKET', qty: 1 }), /shares you hold/)
  setPrice('LIMIT.NS', 111)
  assert.equal((await portfolio(userId)).holdings.length, 0)
})

test('open buys reserve cash, and cancelling releases it', async () => {
  setPrice('HOLD.NS', 100)
  const first = await placeOrder(userId, { symbol: 'HOLD.NS', side: 'BUY', type: 'LIMIT', qty: 6000, limitPrice: 99 })
  await assert.rejects(placeOrder(userId, { symbol: 'HOLD.NS', side: 'BUY', type: 'LIMIT', qty: 6000, limitPrice: 99 }), /Not enough INR cash/)
  await cancelOrder(userId, first.id)
  await assert.rejects(cancelOrder(userId, first.id), /Only open orders/)
  assert.equal((await placeOrder(userId, { symbol: 'HOLD.NS', side: 'BUY', type: 'LIMIT', qty: 6000, limitPrice: 99 })).status, 'OPEN')
  assert.equal((await fund('INR')).cash, START_CASH.INR)
})

test('orders wait while the market is closed, and one that can no longer be paid for is rejected', async () => {
  setPrice('LATE.NS', 100)
  setOpen(false)
  const order = await placeOrder(userId, { symbol: 'LATE.NS', side: 'BUY', type: 'MARKET', qty: 9000 })
  assert.equal(order.status, 'OPEN')
  setPrice('LATE.NS', 120)
  setOpen(true)
  await matchOpen(userId)
  const [after] = await db<{ status: string }>('SELECT status FROM orders WHERE id = $1', [order.id])
  assert.equal(after.status, 'REJECTED')
  assert.equal((await fund('INR')).cash, START_CASH.INR)
})

test('parallel orders cannot spend the same cash twice', async () => {
  setPrice('RACE', 100)
  const results = await Promise.allSettled(Array.from({ length: 5 }, () =>
    placeOrder(userId, { symbol: 'RACE', side: 'BUY', type: 'MARKET', qty: 30 })))
  assert.equal(results.filter((item) => item.status === 'fulfilled').length, 3)
  near((await fund('USD')).cash, 1000, 'cash')
})

test('indices and invalid amounts are refused, and reset restores the account', async () => {
  setPrice('^INDEX', 100)
  setPrice('RESET.NS', 100)
  await assert.rejects(placeOrder(userId, { symbol: '^INDEX', side: 'BUY', type: 'MARKET', qty: 1 }), /Indices cannot/)
  for (const qty of [0, -1, 0.5, Number.NaN, 1_000_001]) {
    await assert.rejects(placeOrder(userId, { symbol: 'RESET.NS', side: 'BUY', type: 'MARKET', qty }), /Quantity/)
  }
  await placeOrder(userId, { symbol: 'RESET.NS', side: 'BUY', type: 'MARKET', qty: 10 })
  await resetDemo(userId)
  const result = await portfolio(userId)
  assert.equal(result.holdings.length, 0)
  assert.deepEqual(result.funds.map((item) => item.cash), [START_CASH.INR, START_CASH.USD])
  assert.equal((await db('SELECT 1 FROM orders WHERE user_id = $1', [userId])).length, 0)
})

test('today counts only changes while the shares were owned, and includes fees', () => {
  // Last close 100, price now 110, at 12:00 in India on 1 December.
  const noon = Date.UTC(2026, 11, 1, 6, 30)
  const price = { price: 110, prevClose: 100, time: noon / 1000 }
  const trade = (side: string, qty: number, fill_price: number, fee: number, at: number) =>
    ({ symbol: 'A.NS', currency: 'INR', side, qty, fill_price, charges: fee, filled_at: new Date(at) })
  const today = noon - 3_600_000, yesterday = noon - 86_400_000
  near(changeToday(10, price, 'INR', [trade('BUY', 10, 110, 0, today)]), 0, 'bought at the current price')
  near(changeToday(10, price, 'INR', [trade('BUY', 10, 104, 2, today)]), 58, 'bought at 104 with a fee of 2')
  near(changeToday(10, price, 'INR', [trade('BUY', 10, 90, 2, yesterday)]), 100, 'kept since yesterday')
  near(changeToday(15, price, 'INR', [trade('BUY', 5, 108, 1, today)]), 109, 'kept 10 and bought 5 more')
  near(changeToday(0, price, 'INR', [trade('SELL', 10, 105, 3, today)]), 47, 'sold all 10')
  near(changeToday(0, price, 'INR', [trade('BUY', 10, 104, 1, today), trade('SELL', 10, 106, 1, today)]), 18, 'bought and sold today')

  // Before the next session opens, the price still belongs to the last session, and so do its trades.
  const lastPrice = { ...price, time: noon / 1000 - 86_400 }
  near(changeToday(10, lastPrice, 'INR', [trade('BUY', 10, 110, 0, yesterday)]), 0, 'before the market opens')

  // At 20:30 UTC on 1 December, it is already 2 December in India, but still 1 December in New York.
  const late = Date.UTC(2026, 11, 1, 20, 30)
  const now = { ...price, time: late / 1000 }
  const earlier = [trade('BUY', 10, 110, 0, Date.UTC(2026, 11, 1, 15))]
  near(changeToday(10, now, 'USD', earlier), 0, 'same day in New York')
  near(changeToday(10, now, 'INR', earlier), 100, 'an earlier day in India')
})

test('the account total for today includes new, kept and sold shares', async () => {
  for (const symbol of ['NEW.NS', 'KEPT.NS', 'SOLD.NS']) setPrice(symbol, 100)
  for (const symbol of ['KEPT.NS', 'SOLD.NS']) await placeOrder(userId, { symbol, side: 'BUY', type: 'MARKET', qty: 10 })
  await db('UPDATE orders SET filled_at = $1 WHERE user_id = $2', [new Date(clock - 3 * 86_400_000).toISOString(), userId])
  for (const symbol of ['NEW.NS', 'KEPT.NS', 'SOLD.NS']) setPrice(symbol, 110)
  await placeOrder(userId, { symbol: 'NEW.NS', side: 'BUY', type: 'MARKET', qty: 10 })
  await placeOrder(userId, { symbol: 'SOLD.NS', side: 'SELL', type: 'MARKET', qty: 10 })
  await db(`UPDATE orders SET filled_at = $1 WHERE user_id = $2 AND (symbol = 'NEW.NS' OR side = 'SELL')`, [new Date(clock).toISOString(), userId])
  const result = await portfolio(userId)
  const row = (symbol: string) => result.holdings.find((item) => item.symbol === symbol)!.dayChange
  near(row('NEW.NS'), -charges('INR', 'BUY', 1100), 'new shares cost only the fee')
  near(row('KEPT.NS'), 100, 'kept shares')
  const inr = result.funds.find((item) => item.currency === 'INR')!
  near(inr.dayChange, 200 - charges('INR', 'BUY', 1100) - charges('INR', 'SELL', 1100), 'account total')
  assert.equal(result.funds.find((item) => item.currency === 'USD')!.dayChange, 0)
})

test('accounts with more than 40 stocks get live prices and filled orders for all of them', async () => {
  const symbols = Array.from({ length: 45 }, (_, i) => `MANY${String(i).padStart(2, '0')}.NS`)
  for (const symbol of symbols) prices.set(symbol, 100)
  clock += 9000
  for (const symbol of symbols) await placeOrder(userId, { symbol, side: 'BUY', type: 'MARKET', qty: 1 })
  for (const symbol of symbols) prices.set(symbol, 150)
  clock += 9000
  const stale = (await portfolio(userId)).holdings.filter((item) => item.ltp !== 150)
  assert.deepEqual(stale.map((item) => item.symbol), [])

  for (const symbol of symbols) await placeOrder(userId, { symbol, side: 'SELL', type: 'LIMIT', qty: 1, limitPrice: 160 })
  for (const symbol of symbols) prices.set(symbol, 170)
  clock += 9000
  await matchOpen(userId)
  const waiting = await db(`SELECT 1 FROM orders WHERE user_id = $1 AND status = 'OPEN'`, [userId])
  assert.equal(waiting.length, 0)
})
