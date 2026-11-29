// Shape of report.json written by market-structure-edge/scripts/analyze.py
export type Status = 'pass' | 'fail' | 'flag' | 'info' | 'n/a'
export type Verdict = 'GO' | 'ADJUST' | 'AVOID'

export interface Level { price: number; label: string; kind: 'entry' | 'stop' | 'target' | 'wall' | 'level'; id?: string }
export interface Marker { time: string | number; text: string }
export interface Bar { time: string | number; open: number; high: number; low: number; close: number; volume: number }
export interface LinePoint { time: string | number; value: number }

export interface Pane {
  bars: Bar[]
  lines: Record<string, LinePoint[]>
  hasVolume: boolean
  levels: Level[]
  markers: Marker[]
}

export interface Mark {
  id: string
  name: string
  status: Status
  detail: string
  evidence: string
  levels?: Level[]
}

export interface Plan {
  basis: string
  entry: number
  stop: number
  qty: number
  risk_per_share: number
  risk_total: number
  targets: number[]
  size_multiplier?: number
}

export interface Report {
  symbol: string
  market: 'IN' | 'US'
  source: string
  kind: 'equity' | 'index'
  asof: string
  generated: string
  intent: string
  verdict: Verdict
  reasons: string[]
  plan: Plan | null
  last_close: number
  marks: Mark[]
  notes: string[]
  chart?: { daily: Pane; intraday: Pane | null }
}

export function isReport(x: unknown): x is Report {
  const r = x as Report
  return !!r && typeof r.symbol === 'string' && Array.isArray(r.marks) && typeof r.verdict === 'string'
}
