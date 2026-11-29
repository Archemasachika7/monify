export type Side = 'buy' | 'sell'
type BookSide = 'bid' | 'ask'
type RelativeSide = 'resting' | 'opposite'
type ReplayEvent = { kind: 'take' | 'add' | 'cancel'; side: RelativeSide; quantity: number }
type Lot = { quantity: number; yours?: true }
type Level = { price: number; lots: Lot[] }
type Book = Record<BookSide, Level[]>

export type Fill = { price: number; quantity: number; method: 'limit' | 'market' }
export type Depth = { price: number; quantity: number; yours: number }

export const REPLAY_CASES = {
  balanced: {
    name: 'Balanced book',
    description: 'Flow on both sides',
    spread: 2,
    bid: [60, 95, 120, 140, 180, 240],
    ask: [45, 95, 125, 155, 185, 245],
    events: [
      { kind: 'add', side: 'resting', quantity: 28 },
      { kind: 'take', side: 'resting', quantity: 35 },
      { kind: 'cancel', side: 'resting', quantity: 15 },
      { kind: 'take', side: 'resting', quantity: 38 },
      { kind: 'take', side: 'opposite', quantity: 30 },
      { kind: 'take', side: 'resting', quantity: 65 },
      { kind: 'add', side: 'opposite', quantity: 20 },
      { kind: 'take', side: 'opposite', quantity: 36 },
    ],
  },
  fast: {
    name: 'Runaway market',
    description: 'The far side thins out',
    spread: 2,
    bid: [95, 110, 140, 150, 180, 240],
    ask: [35, 40, 55, 75, 140, 285],
    events: [
      { kind: 'take', side: 'opposite', quantity: 35 },
      { kind: 'add', side: 'resting', quantity: 50 },
      { kind: 'take', side: 'opposite', quantity: 38 },
      { kind: 'take', side: 'resting', quantity: 18 },
      { kind: 'take', side: 'opposite', quantity: 52 },
      { kind: 'cancel', side: 'resting', quantity: 20 },
      { kind: 'take', side: 'resting', quantity: 23 },
      { kind: 'take', side: 'opposite', quantity: 64 },
    ],
  },
  shock: {
    name: 'Liquidity shock',
    description: 'A rush into your quote',
    spread: 6,
    bid: [30, 55, 75, 115, 200, 260],
    ask: [55, 70, 90, 130, 185, 250],
    events: [
      { kind: 'cancel', side: 'resting', quantity: 10 },
      { kind: 'take', side: 'resting', quantity: 100 },
      { kind: 'take', side: 'resting', quantity: 110 },
      { kind: 'take', side: 'resting', quantity: 95 },
      { kind: 'take', side: 'opposite', quantity: 10 },
      { kind: 'take', side: 'resting', quantity: 5 },
      { kind: 'add', side: 'opposite', quantity: 15 },
      { kind: 'take', side: 'resting', quantity: 20 },
    ],
  },
} satisfies Record<string, {
  name: string; description: string; spread: number; bid: number[]; ask: number[]; events: ReplayEvent[]
}>

export type ReplayCase = keyof typeof REPLAY_CASES
export const REPLAY_SIZES = [40, 90, 160] as const
type ReplaySize = typeof REPLAY_SIZES[number]

function makeBook(scenario: ReplayCase, side: Side): Book {
  const { spread, bid, ask } = REPLAY_CASES[scenario]
  const bids = side === 'buy' ? bid : ask
  const asks = side === 'buy' ? ask : bid
  return {
    bid: bids.map((quantity, i) => ({ price: 10_000 - spread / 2 - i, lots: [{ quantity }] })),
    ask: asks.map((quantity, i) => ({ price: 10_000 + spread / 2 + i, lots: [{ quantity }] })),
  }
}

function sweep(levels: Level[], quantity: number, onFill: (lot: Lot, price: number, quantity: number) => void) {
  for (const level of levels) {
    while (quantity > 0 && level.lots.length) {
      const lot = level.lots[0]
      const filled = Math.min(lot.quantity, quantity)
      onFill(lot, level.price, filled)
      lot.quantity -= filled
      quantity -= filled
      if (!lot.quantity) level.lots.shift()
    }
    if (!quantity) break
  }
}

function depth(levels: Level[]): Depth[] {
  return levels.filter(({ lots }) => lots.length).map(({ price, lots }) => ({
    price,
    quantity: lots.reduce((total, lot) => total + lot.quantity, 0),
    yours: lots.find((lot) => lot.yours)?.quantity ?? 0,
  }))
}

function snapshot(book: Book, restingLevel: Level, fills: Fill[], event: string) {
  const place = restingLevel.lots.findIndex((lot) => lot.yours)
  const bids = depth(book.bid)
  const asks = depth(book.ask)
  return {
    bids, asks, event, fills: [...fills],
    filled: fills.reduce((total, fill) => total + fill.quantity, 0),
    queueAhead: place < 0 ? null : restingLevel.lots.slice(0, place).reduce((total, lot) => total + lot.quantity, 0),
    spread: asks[0].price - bids[0].price,
  }
}

export function buildReplay(scenario: ReplayCase, side: Side, quantity: ReplaySize) {
  const book = makeBook(scenario, side)
  const resting = side === 'buy' ? 'bid' : 'ask'
  const opposite = side === 'buy' ? 'ask' : 'bid'
  const restingLevel = book[resting][0]
  const quote = restingLevel.price
  const midpoint = (book.bid[0].price + book.ask[0].price) / 2

  const immediate: Fill[] = []
  sweep(makeBook(scenario, side)[opposite], quantity, (_, price, size) => {
    immediate.push({ price, quantity: size, method: 'market' })
  })

  const fills: Fill[] = []
  const initial = snapshot(book, restingLevel, fills, 'The opening book')
  restingLevel.lots.push({ quantity, yours: true })
  const frames = [snapshot(book, restingLevel, fills, 'Your limit order joined the back of the queue.')]

  for (const event of REPLAY_CASES[scenario].events) {
    const bookSide = event.side === 'resting' ? resting : opposite
    let description: string
    if (event.kind === 'take') {
      sweep(book[bookSide], event.quantity, (lot, price, size) => {
        if (lot.yours) fills.push({ price, quantity: size, method: 'limit' })
      })
      const aggressor = bookSide === 'bid' ? 'sell' : 'buy'
      description = `Market ${aggressor} for ${event.quantity} shares.`
    } else if (event.kind === 'add') {
      const best = book[bookSide].find((level) => level.lots.length)!
      best.lots.push({ quantity: event.quantity })
      description = `${event.quantity} shares joined the back of the best ${bookSide}.`
    } else {
      const first = restingLevel.lots[0]
      const removed = first && !first.yours ? Math.min(first.quantity, event.quantity) : 0
      if (removed) {
        first.quantity -= removed
        if (!first.quantity) restingLevel.lots.shift()
      }
      description = `${removed} shares canceled ahead of your order.`
    }
    frames.push(snapshot(book, restingLevel, fills, description))
  }

  const remaining = quantity - frames[frames.length - 1].filled
  if (remaining) {
    restingLevel.lots = restingLevel.lots.filter((lot) => !lot.yours)
    sweep(book[opposite], remaining, (_, price, size) => {
      fills.push({ price, quantity: size, method: 'market' })
    })
  }
  frames.push(snapshot(book, restingLevel, fills, remaining
    ? `Deadline reached. The remaining ${remaining} shares crossed the spread.`
    : 'Deadline reached. Your order was already fully filled.'))

  return { initial, frames, immediate, quote, midpoint, remaining }
}

export function executionStats(fills: Fill[], midpoint: number, side: Side) {
  const shares = fills.reduce((total, fill) => total + fill.quantity, 0)
  const notional = fills.reduce((total, fill) => total + fill.price * fill.quantity, 0)
  const direction = side === 'buy' ? 1 : -1
  const cost = direction * (notional - midpoint * shares)
  return {
    average: notional / shares,
    cost,
    bps: cost / (midpoint * shares) * 10_000,
  }
}
