import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { downloadCsv, loadHistories, MARKET_SOURCE_NAMES, parseUniverse, sameMarket, UNIVERSES } from '../../lib/terminalData'
import { marketOf, screenRow } from '../../lib/terminalMath'
import { ErrorLine, Field } from './controls'
import { button, input, percent, primary, useRun } from './form'

type Row = NonNullable<ReturnType<typeof screenRow>>
const SORT = { return63: '63-session return', return20: '20-session return', volumeRatio: 'Relative volume', turnover: 'Average turnover', annualVol: 'Annualized volatility' } as const
type Sort = keyof typeof SORT

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const plain = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })

export function Scanner({ initial }: { initial: string }) {
  const [universe, setUniverse] = useState(initial || UNIVERSES.India.join(', '))
  const [sort, setSort] = useState<Sort>('return63')
  const [filter, setFilter] = useState<'all' | 'trend' | 'breakout'>('all')
  const { result, error, busy, run } = useRun<{ rows: Row[]; unavailable: string[]; total: number }>()

  const rows = (result?.rows ?? []).filter((r) => filter === 'all' || (filter === 'trend' ? r.above50 : r.breakout))
    .sort((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity))
  const scanner = () => run(async () => {
    const symbols = parseUniverse(universe, 24)
    sameMarket(symbols)
    const { histories, missing } = await loadHistories(symbols, '2Y')
    const results: Row[] = []
    for (const history of histories) {
      const row = screenRow(history)
      if (row) results.push(row)
      else missing.push(history.symbol)
    }
    if (!results.length) throw new Error('No symbols had the 22 completed daily bars needed for a scan.')
    return { rows: results, unavailable: missing, total: symbols.length }
  })
  const importWatchlist = () => run(async () => {
    const items = (await api.watchlist()).items
    const market = marketOf(parseUniverse(universe, 24)[0])
    const symbols = items.filter((item) => marketOf(item.symbol) === market).slice(0, 24).map((item) => item.symbol)
    if (!symbols.length) throw new Error('Your watchlist has no tickers for the current market.')
    setUniverse(symbols.join(', '))
    return undefined
  })

  return (
    <section className="space-y-4">
      <form className="card space-y-3 p-4" onSubmit={(event) => { event.preventDefault(); void scanner() }}>
        <Field title="Scan universe">
          <textarea className={input} rows={2} value={universe} onChange={(event) => setUniverse(event.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => setUniverse(UNIVERSES.India.join(', '))}>India sample</button>
          <button type="button" className={button} onClick={() => setUniverse(UNIVERSES.US.join(', '))}>U.S. sample</button>
          <button type="button" className={button} disabled={busy} onClick={() => void importWatchlist()}>Use my watchlist</button>
          <button className={primary} disabled={busy}>{busy ? 'Loading…' : 'Run scan'}</button>
        </div>
        <p className="text-xs text-muted">Up to 24 tickers from one market. Uses completed daily bars. Sample lists are illustrative.</p>
        <ErrorLine error={error} />
      </form>
      {result && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
            <p className="mr-auto text-sm" role="status">{rows.length} shown · {result.rows.length}/{result.total} with data</p>
            <select aria-label="Filter" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className={button}>
              <option value="all">All results</option><option value="trend">Above 50-day average</option><option value="breakout">20-session breakout</option>
            </select>
            <select aria-label="Sort" value={sort} onChange={(event) => setSort(event.target.value as Sort)} className={button}>
              {Object.entries(SORT).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="button" className={button} disabled={!rows.length} onClick={() => downloadCsv('monify-screen.csv', [
              ['Symbol','Last session','Close','20-session return','63-session return','126-session return','Annualized volatility','Max drawdown','Relative volume','Average daily turnover','Above 50-day average','20-session breakout','Source'],
              ...rows.map((r) => [r.symbol,r.day,r.close,r.return20,r.return63,r.return126,r.annualVol,r.maxDrawdown,r.volumeRatio,r.turnover,r.has50 ? String(r.above50) : null,String(r.breakout),r.source]),
            ])}>Export CSV</button>
          </div>
          <div className="overflow-x-auto">
            <table className="num w-full whitespace-nowrap text-left text-xs">
              <thead className="bg-sunk text-muted"><tr>{['Symbol', 'Close', '20d', '63d', '126d', 'Ann. vol', 'Drawdown', 'Rel. vol', 'Avg turnover', '50d trend', '20d breakout', 'Actions'].map((label) => <th key={label} scope="col" className="p-3 font-medium">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r) => (
                <tr key={r.symbol}>
                  <th scope="row" className="p-3">
                    <Link to={`/app/stock/${encodeURIComponent(r.symbol)}`} className="font-semibold text-accent">{r.symbol}</Link>
                    <span className="block font-normal text-muted">{r.day}{r.source ? ` · ${MARKET_SOURCE_NAMES[r.source]}` : ''}</span>
                  </th>
                  <td className="p-3">{plain.format(r.close)}</td><td className="p-3">{percent(r.return20)}</td><td className="p-3">{percent(r.return63)}</td><td className="p-3">{percent(r.return126)}</td>
                  <td className="p-3">{percent(r.annualVol)}</td><td className="p-3">{percent(r.maxDrawdown)}</td>
                  <td className="p-3">{r.volumeRatio == null ? '—' : `${r.volumeRatio.toFixed(1)}×`}</td><td className="p-3">{r.turnover == null ? '—' : compact.format(r.turnover)}</td>
                  <td className="p-3">{r.has50 ? (r.above50 ? 'Above' : 'Below') : '—'}</td><td className="p-3">{r.breakout ? 'Yes' : '—'}</td>
                  <td className="p-3"><Link to={`?tab=compare&symbol=${encodeURIComponent(r.symbol)}`} className="mr-3 text-accent">Compare</Link><Link to={`?tab=lab&symbol=${encodeURIComponent(r.symbol)}`} className="text-accent">Test</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {!rows.length && <p className="p-3 text-sm text-muted">No rows match this filter.</p>}
          {!!result.unavailable.length && <p className="border-t border-line p-3 text-xs text-muted">Missing or insufficient history for {result.unavailable.join(', ')}.</p>}
        </div>
      )}
    </section>
  )
}
