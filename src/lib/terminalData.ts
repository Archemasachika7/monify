import { api, type MarketSource } from './api'
import { completedBars, marketOf, parseSymbol, type History } from './terminalMath'

export const MARKET_SOURCE_NAMES: Record<MarketSource, string> = {
  'angel-one': 'Angel One', yahoo: 'Yahoo Finance', 'alpaca-iex': 'Alpaca IEX', 'alpaca-sip': 'Alpaca SIP',
}

export const UNIVERSES = {
  India: ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'ICICIBANK.NS', 'SBIN.NS', 'LT.NS', 'BHARTIARTL.NS', 'SUNPHARMA.NS', 'HINDUNILVR.NS', 'NIFTYBEES.NS', 'GOLDBEES.NS'],
  US: ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'JPM', 'XOM', 'UNH', 'SPY', 'QQQ', 'GLD'],
} as const

export function parseUniverse(raw: string, maximum: number): string[] {
  const input = raw.split(/[\s,]+/).filter(Boolean)
  if (!input.length) throw new Error('Enter at least one ticker.')
  const symbols = input.map((value) => {
    const symbol = parseSymbol(value)
    if (!symbol) throw new Error(`Unsupported ticker: ${value.slice(0, 32)}.`)
    return symbol
  })
  const unique = [...new Set(symbols)]
  if (unique.length > maximum) throw new Error(`Use up to ${maximum} tickers at a time.`)
  return unique
}

export function sameMarket(symbols: string[]) {
  const market = marketOf(symbols[0])
  if (symbols.some((symbol) => marketOf(symbol) !== market)) {
    throw new Error('Use one market at a time for same-session analysis and currency consistency.')
  }
  return market
}

export async function loadHistories(symbols: string[], range = '2Y') {
  const histories: History[] = []
  const missing: string[] = []
  for (let i = 0; i < symbols.length; i += 4) {
    const batch = symbols.slice(i, i + 4)
    const results = await Promise.allSettled(batch.map((symbol) => api.chart(symbol, range)))
    results.forEach((result, index) => {
      const symbol = batch[index]
      if (result.status === 'fulfilled') {
        const bars = completedBars(result.value.bars, marketOf(symbol))
        if (bars.length) {
          histories.push({ symbol, bars, source: result.value.source })
          return
        }
      }
      missing.push(symbol)
    })
  }
  return { histories, missing }
}

type Cell = number | string | null | undefined

export function downloadCsv(filename: string, rows: Cell[][]) {
  const csv = rows.map((row) => row.map((value) => {
    let content = value == null ? '' : String(value)
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(value)) content = `'${content}`
    return `"${content.replace(/"/g, '""')}"`
  }).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function parseWeights(raw: string) {
  const chunks = raw.split(/[\s,]+/).filter(Boolean)
  if (!chunks.length || chunks.length > 12) throw new Error('Enter one to twelve ticker:weight pairs.')
  const positions = chunks.map((chunk) => {
    const [left, right, extra] = chunk.split(':')
    const symbol = parseSymbol(left)
    const weight = Number(right)
    if (!symbol || extra !== undefined || !Number.isFinite(weight) || weight <= 0 || weight > 100) {
      throw new Error('Use positive percentages, for example NVDA:40 SPY:30.')
    }
    return { symbol, weight: weight / 100 }
  })
  if (new Set(positions.map((position) => position.symbol)).size !== positions.length) throw new Error('Each ticker can appear once.')
  if (positions.reduce((sum, position) => sum + position.weight, 0) > 1 + 1e-9) throw new Error('Total allocation cannot exceed 100%. The remainder is cash.')
  sameMarket(positions.map((position) => position.symbol))
  return positions
}
