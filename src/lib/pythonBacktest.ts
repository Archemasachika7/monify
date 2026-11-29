import type { Bar } from './api'

type Signal = { time: number; side: 'BUY' | 'SELL'; quantity: number }
type Fill = Signal & { price: number }

export function barsCsv(bars: Bar[]) {
  return ['time,open,high,low,close,volume', ...bars.map((b) => [b.time, b.open, b.high, b.low, b.close, b.volume].join(','))].join('\n') + '\n'
}

export function readSignals(csv: string, bars: Bar[]): Signal[] {
  const [header, ...rows] = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/)
  if (header?.trim().toLowerCase() !== 'time,side,quantity') throw new Error('Use the CSV header time,side,quantity.')
  const validTimes = new Set(bars.slice(0, -1).map((bar) => bar.time))
  const seen = new Set<number>()
  return rows.flatMap((row, index) => {
    if (!row.trim()) return []
    const [timeText, sideText, quantityText, ...extra] = row.split(',').map((field) => field.trim())
    const time = Number(timeText), side = sideText?.toUpperCase(), quantity = Number(quantityText)
    const line = `Line ${index + 2}`
    if (extra.length || (side !== 'BUY' && side !== 'SELL') || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error(`${line}: use BUY or SELL and a positive whole-share quantity.`)
    }
    if (!validTimes.has(time)) throw new Error(`${line}: use a time from the downloaded candles that has a following candle.`)
    if (seen.has(time)) throw new Error(`${line}: use one signal per candle.`)
    seen.add(time)
    return [{ time, side, quantity }]
  })
}

export function replaySignals(bars: Bar[], signals: Signal[], start: number, currency: string) {
  const byTime = new Map(signals.map((signal) => [signal.time, signal]))
  const feeRate = currency === 'INR' ? 0.0012 : 0.0001
  let cash = start, shares = 0, skipped = 0, peak = start, drawdown = 0
  const fills: Fill[] = []

  for (let i = 0; i < bars.length; i++) {
    const { time, open, close } = bars[i]
    const signal = i > 0 ? byTime.get(bars[i - 1].time) : undefined
    if (signal) {
      const buy = signal.side === 'BUY'
      const total = signal.quantity * open
      const cost = total * (1 + feeRate)
      if (buy ? cash >= cost : shares >= signal.quantity) {
        cash += buy ? -cost : total * (1 - feeRate)
        shares += buy ? signal.quantity : -signal.quantity
        fills.push({ ...signal, time, price: open })
      } else skipped++
    }
    const value = cash + shares * close
    peak = Math.max(peak, value)
    drawdown = Math.max(drawdown, (peak - value) / peak)
  }

  const value = cash + shares * bars[bars.length - 1].close
  return { fills, skipped, value, drawdown: drawdown * 100, returnPct: (value / start - 1) * 100 }
}
