// Desk command grammar and saved workspace. Kept free of React so it can be tested directly.
import { parseSymbol } from './terminalMath'
import { UNIVERSES } from './terminalData'

export type PanelCode = 'MON' | 'MAP' | 'GP' | 'DES' | 'VOL' | 'DIST' | 'MC' | 'PAIR' | 'CORR' | 'MOOD' | 'SECT' | 'OV' | 'NEWS' | 'ASK'
export type LinkCode = 'SCAN' | 'COMP' | 'RISK' | 'LAB' | 'NOTE' | 'EVT' | 'TRADE'
export type DeskMarket = 'IN' | 'US'

export const PANELS: { code: PanelCode; name: string; about: string; scope: 'market' | 'stock' }[] = [
  { code: 'MON', name: 'Market monitor', about: 'NSE indices, breadth, VIX, valuation and movers (off by default)', scope: 'market' },
  { code: 'MAP', name: 'Turnover map', about: 'The 50 most traded NSE stocks, sized by value (off by default)', scope: 'market' },
  { code: 'GP', name: 'Price chart', about: 'Daily candles with 20, 50 and 200-day averages', scope: 'stock' },
  { code: 'DES', name: 'NSE snapshot', about: 'NSE quote, 52-week range and corporate actions (off by default)', scope: 'stock' },
  { code: 'VOL', name: 'Volatility', about: 'Six estimators and a volatility cone', scope: 'stock' },
  { code: 'DIST', name: 'Tail risk', about: 'Return shape, plus a VaR model tested on unseen days', scope: 'stock' },
  { code: 'MC', name: 'Scenarios', about: '4,000 paths resampled from real trading days', scope: 'stock' },
  { code: 'PAIR', name: 'Pairs', about: 'Cointegration test, hedge ratio and spread z-score', scope: 'stock' },
  { code: 'CORR', name: 'Correlation', about: 'Clustered correlations across a market sample', scope: 'market' },
  { code: 'MOOD', name: 'Market mood', about: 'Index trend, directness, daily range and fear gauge against the last year', scope: 'market' },
  { code: 'SECT', name: 'Sectors', about: 'Sector indices against the main index over a day, week or month', scope: 'market' },
  { code: 'OV', name: 'Option value', about: 'Black-Scholes price, Greeks and implied volatility', scope: 'stock' },
  { code: 'NEWS', name: 'News', about: 'Recent headlines for this stock from the server’s news service (off by default)', scope: 'stock' },
  { code: 'ASK', name: 'Ask', about: 'An AI helper that explains this stock’s chart and news. Never advice (off by default)', scope: 'stock' },
]

export const LINKS: { code: LinkCode; name: string; tab?: string }[] = [
  { code: 'SCAN', name: 'Screener', tab: 'scan' },
  { code: 'COMP', name: 'Compare', tab: 'compare' },
  { code: 'RISK', name: 'Portfolio risk', tab: 'risk' },
  { code: 'LAB', name: 'Strategy lab', tab: 'lab' },
  { code: 'NOTE', name: 'Filings and notes', tab: 'journal' },
  { code: 'EVT', name: 'Event study', tab: 'event' },
  { code: 'TRADE', name: 'Paper trade' },
]

const ALIASES = new Map([
  ['NIFTY', '^NSEI'], ['NIFTY50', '^NSEI'], ['BANKNIFTY', '^NSEBANK'], ['SENSEX', '^BSESN'], ['SPX', '^GSPC'], ['NASDAQ', '^IXIC'],
])
const US_NAMES = new Set<string>(UNIVERSES.US)
const panelCodes = new Set<string>(PANELS.map((panel) => panel.code))
const linkCodes = new Set<string>(LINKS.map((link) => link.code))

export const isPanel = (value: unknown): value is PanelCode => typeof value === 'string' && panelCodes.has(value)

/** TCS becomes TCS.NS unless it is marked US or is in the U.S. sample list. */
export function resolveTicker(token: string, market?: DeskMarket): string | null {
  const raw = token.toUpperCase()
  const alias = ALIASES.get(raw)
  if (alias) return alias
  if (raw.startsWith('^') || /\.(NS|BO)$/.test(raw)) return parseSymbol(raw)
  if (market === 'US' || (!market && US_NAMES.has(raw))) return parseSymbol(raw)
  return parseSymbol(`${raw}.NS`)
}

export type Command =
  | { kind: 'panel'; code?: PanelCode; symbol?: string; peer?: string }
  | { kind: 'link'; code: LinkCode; symbol?: string }
  | { kind: 'layout'; panes: 1 | 2 | 4 }
  | { kind: 'help' }
  | { kind: 'error'; message: string }

/**
 * Grammar: [ticker [IN|US]] [peer [IN|US]] [code]
 * The code may come first or last, so "VOL TCS" and "TCS VOL" both work.
 */
export function parseCommand(input: string): Command {
  const tokens = input.trim().toUpperCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return { kind: 'error', message: 'Type a ticker, a code, or both. For example: TCS VOL.' }
  if (tokens.length === 1 && (tokens[0] === 'HELP' || tokens[0] === '?')) return { kind: 'help' }
  if (tokens[0] === 'LAYOUT') {
    const panes = Number(tokens[1])
    return tokens.length === 2 && (panes === 1 || panes === 2 || panes === 4)
      ? { kind: 'layout', panes }
      : { kind: 'error', message: 'Use LAYOUT 1, LAYOUT 2 or LAYOUT 4.' }
  }

  const isCode = (token: string) => panelCodes.has(token) || linkCodes.has(token)
  let code: string | undefined
  if (isCode(tokens[tokens.length - 1])) code = tokens.pop()
  else if (isCode(tokens[0])) code = tokens.shift()

  const symbols: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const next = tokens[i + 1]
    const market = next === 'IN' || next === 'US' ? next : undefined
    const symbol = resolveTicker(tokens[i], market)
    if (!symbol) return { kind: 'error', message: `${tokens[i].slice(0, 24)} is not a ticker or code. Type HELP to see every code.` }
    symbols.push(symbol)
    if (market) i++
  }
  if (symbols.length > 2) return { kind: 'error', message: 'Use one ticker, or two with PAIR.' }
  if (symbols.length === 2 && code !== 'PAIR') return { kind: 'error', message: 'Two tickers work with PAIR. For example: HDFCBANK ICICIBANK PAIR.' }
  if (symbols.length === 2 && symbols[0] === symbols[1]) return { kind: 'error', message: 'Choose two different tickers.' }

  const [symbol, peer] = symbols
  if (code && linkCodes.has(code)) return { kind: 'link', code: code as LinkCode, ...(symbol && { symbol }) }
  return { kind: 'panel', ...(isPanel(code) && { code }), ...(symbol && { symbol }), ...(peer && { peer }) }
}

// ── workspace ──

export interface Pane { code: PanelCode; symbol: string; peer: string; pinned: boolean }
export interface Workspace { layout: 1 | 2 | 4; focus: number; panes: Pane[] }

const pane = (code: PanelCode): Pane => ({ code, symbol: 'RELIANCE.NS', peer: '', pinned: false })
export const DEFAULT_WORKSPACE: Workspace = { layout: 4, focus: 1, panes: [pane('CORR'), pane('GP'), pane('VOL'), pane('MC')] }

/** Read a saved workspace. Anything unexpected falls back to the default. */
export function readWorkspace(raw: string | null): Workspace {
  try {
    const saved = JSON.parse(raw ?? '') as Partial<Workspace>
    const layout = saved.layout
    const focus = saved.focus
    if (layout !== 1 && layout !== 2 && layout !== 4) return DEFAULT_WORKSPACE
    if (!Array.isArray(saved.panes) || saved.panes.length !== 4) return DEFAULT_WORKSPACE
    const panes = saved.panes.map((item) => {
      const symbol = parseSymbol(String(item?.symbol ?? ''))
      const peer = item?.peer ? parseSymbol(String(item.peer)) : ''
      if (!isPanel(item?.code) || !symbol || peer === null) throw new Error('invalid pane')
      return { code: item.code, symbol, peer, pinned: item.pinned === true }
    })
    return { layout, focus: Number.isInteger(focus) && focus! >= 0 && focus! < layout ? focus! : 0, panes }
  } catch {
    return DEFAULT_WORKSPACE
  }
}

/** Load a command into the focused pane. A new ticker also moves every unpinned pane. */
export function applyPanel(state: Workspace, command: Extract<Command, { kind: 'panel' }>): Workspace {
  const panes = state.panes.map((item, index) => {
    const focused = index === state.focus
    if (!focused && (item.pinned || !command.symbol)) return item
    const symbol = command.symbol ?? item.symbol
    // A peer only makes sense beside the stock it was chosen for.
    const peer = focused && command.peer ? command.peer : symbol === item.symbol ? item.peer : ''
    return { ...item, symbol, peer, code: focused && command.code ? command.code : item.code }
  })
  return { ...state, panes }
}

const PEERS = new Map([
  ['HDFCBANK.NS', 'ICICIBANK.NS'], ['ICICIBANK.NS', 'HDFCBANK.NS'], ['TCS.NS', 'INFY.NS'], ['INFY.NS', 'TCS.NS'],
  ['AAPL', 'MSFT'], ['MSFT', 'AAPL'], ['GOOGL', 'META'], ['META', 'GOOGL'],
])

export function defaultPeer(symbol: string) {
  const peer = PEERS.get(symbol)
  if (peer) return peer
  if (/\.(NS|BO)$/.test(symbol)) return '^NSEI'
  if (symbol === '^NSEI') return '^NSEBANK'
  if (symbol === '^NSEBANK' || symbol === '^BSESN') return '^NSEI'
  return symbol === 'SPY' ? 'QQQ' : 'SPY'
}
