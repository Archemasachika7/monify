// MOOD (index trend, directness, daily range and fear gauge) and SECT (sector indices against the main
// index). Ideas from the open-source Market Lab project; both describe the past only.
import { useMemo, useState } from 'react'
import { ema, regime, versus, words } from '../../lib/regime'
import { marketOf } from '../../lib/terminalMath'
import { useHistories } from '../../lib/useHistories'
import { Plot } from './charts'
import { Choice, Empty, Note, Sized, Stats } from './ui'

const pct = (value: number, digits = 1) => `${value < 0 ? '−' : value > 0 ? '+' : ''}${Math.abs(value * 100).toFixed(digits)}%`
const plain = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

const pairFor = (symbol: string) => (marketOf(symbol) === 'IN' ? { index: '^NSEI', fear: '^INDIAVIX', fearName: 'India VIX' } : { index: '^GSPC', fear: '^VIX', fearName: 'VIX' })

const SECTORS = {
  IN: [['^NSEBANK', 'Bank'], ['^CNXIT', 'IT'], ['^CNXAUTO', 'Auto'], ['^CNXPHARMA', 'Pharma'], ['^CNXFMCG', 'FMCG'], ['^CNXMETAL', 'Metal'],
    ['^CNXENERGY', 'Energy'], ['^CNXREALTY', 'Realty'], ['^CNXPSUBANK', 'PSU Bank'], ['^CNXINFRA', 'Infrastructure']],
  US: [['XLK', 'Technology'], ['XLF', 'Financials'], ['XLV', 'Health care'], ['XLY', 'Consumer discretionary'], ['XLP', 'Consumer staples'],
    ['XLE', 'Energy'], ['XLI', 'Industrials'], ['XLB', 'Materials'], ['XLU', 'Utilities'], ['XLRE', 'Real estate']],
} as const

export function MoodPanel({ symbol }: { symbol: string }) {
  const { index, fear, fearName } = pairFor(symbol)
  const state = useHistories(`${index},${fear}`, true)
  const indexBars = state?.histories.find((h) => h.symbol === index)?.bars
  const fearBars = state?.histories.find((h) => h.symbol === fear)?.bars
  const reading = useMemo(() => (indexBars ? regime(indexBars, fearBars?.map((bar) => bar.close) ?? []) : null), [indexBars, fearBars])
  const chart = useMemo(() => {
    if (!indexBars) return null
    const closes = indexBars.map((bar) => bar.close)
    const start = Math.max(0, closes.length - 252)
    return { labels: indexBars.slice(start).map((bar) => bar.day), closes: closes.slice(start), e50: ema(closes, 50).slice(start), e200: ema(closes, 200).slice(start) }
  }, [indexBars])

  if (!state) return <Empty busy>Loading {index}…</Empty>
  if (!indexBars) return <Empty>{state.error || `No daily history for ${index}.`}</Empty>
  if (!reading || !chart) return <Empty>{index} needs at least 210 sessions for a reading.</Empty>
  const [trend, movement, range] = words(reading)
  return (
    <div className="desk-fill">
      <p className="desk-readout"><b>{trend}</b><span className="desk-muted">{movement} · {range}</span></p>
      <Stats items={[
        ['Close vs 200-day average', pct(reading.close / reading.ema200 - 1), 'Above zero means the index is above its 200-day exponential average'],
        ['50-day average, 10-day change', pct(reading.slope50, 2), 'How fast the 50-day exponential average is rising or falling'],
        ['Directness, 10 days', reading.efficiency.toFixed(2), 'Net move divided by the sum of daily moves. 1 is a straight line; under 0.25 is choppy'],
        ['Daily range (ATR 14)', `${(reading.atrPct * 100).toFixed(2)}%`, 'Average true range over 14 sessions, as a share of the close'],
        ['Range vs last year', `${Math.round(reading.atrRank * 100)}th pct`, "Where today's daily range sits among the last year's readings"],
        ...(reading.vix ? [
          [fearName, `${reading.vix.level.toFixed(2)} (${pct(reading.vix.change)}, 5d)`, "The options market's expected volatility. Higher means more fear"],
          [`${fearName} vs last year`, `${Math.round(reading.vix.rank * 100)}th pct`, "Where today's reading sits among the last year's"],
        ] as [string, string, string][] : []),
      ]} />
      <Sized>
        {(width, height) => (
          <Plot width={width} height={height} labels={chart.labels} format={(v) => plain.format(v)} ariaLabel={`${index} with its 50 and 200-day averages over the last year`}
            series={[
              { name: index, color: 'var(--ink)', values: chart.closes },
              { name: '50-day average', color: 'var(--series-1)', values: chart.e50 },
              { name: '200-day average', color: 'var(--series-2)', values: chart.e200, dashed: true },
            ]} />
        )}
      </Sized>
      <Note>{indexBars.length} sessions through {indexBars[indexBars.length - 1].day}. Ranks use the last {reading.window} sessions.{fearBars ? '' : ` ${fearName} did not load.`} This describes the past; it is not a forecast.</Note>
    </div>
  )
}

const PERIODS = [{ value: 1, label: '1 day' }, { value: 5, label: '1 week' }, { value: 21, label: '1 month' }]

export function SectorPanel({ symbol, onPick }: { symbol: string; onPick: (symbol: string) => void }) {
  const { index } = pairFor(symbol)
  const list = SECTORS[marketOf(symbol)]
  const state = useHistories([index, ...list.map(([ticker]) => ticker)].join(','), true)
  const [days, setDays] = useState(5)
  const rows = useMemo(() => {
    const indexBars = state?.histories.find((h) => h.symbol === index)?.bars
    if (!indexBars) return null
    return list.map(([ticker, name]) => {
      const bars = state!.histories.find((h) => h.symbol === ticker)?.bars
      return { ticker, name, move: bars ? versus(bars, indexBars, days) : null }
    }).sort((a, b) => (b.move?.gap ?? -Infinity) - (a.move?.gap ?? -Infinity))
  }, [state, index, list, days])

  if (!state) return <Empty busy>Loading sectors…</Empty>
  if (!rows) return <Empty>{state.error || `No daily history for ${index}.`}</Empty>
  const widest = Math.max(0.0005, ...rows.map((row) => Math.abs(row.move?.gap ?? 0)))
  return (
    <div className="desk-fill">
      <div className="desk-tools"><Choice label="Period" value={days} options={PERIODS} onChange={setDays} /></div>
      <ul className="flex flex-1 flex-col gap-1 overflow-auto text-sm" aria-label={`Sectors against ${index}`}>
        {rows.map(({ ticker, name, move }) => (
          <li key={ticker}>
            <button type="button" className="grid w-full grid-cols-[minmax(6rem,30%)_1fr_auto] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-[var(--sunk)]"
              title={`Open ${ticker} on a price chart`} onClick={() => onPick(ticker)}>
              <span>{name}</span>
              <span className="relative h-3" aria-hidden>
                <i className="absolute inset-y-0 left-1/2 w-px bg-[var(--line)]" />
                {move && (
                  <i className={`absolute inset-y-0.5 rounded-sm ${move.gap >= 0 ? 'bg-[var(--up)]' : 'bg-[var(--down)]'}`}
                    style={move.gap >= 0 ? { left: '50%', width: `${(move.gap / widest) * 50}%` } : { right: '50%', width: `${(-move.gap / widest) * 50}%` }} />
                )}
              </span>
              <span className="desk-muted text-xs tabular-nums">{move ? `${pct(move.gap)} vs index, ${pct(move.own)} own` : 'No data'}</span>
            </button>
          </li>
        ))}
      </ul>
      <Note>Return over the last {days} shared sessions minus {index}'s, strongest first. Click a row to chart it. Past moves only.{state.missing.length ? ` Not loaded: ${state.missing.join(', ')}.` : ''}</Note>
    </div>
  )
}
