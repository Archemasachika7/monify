import { useState } from 'react'
import { loadHistories, MARKET_SOURCE_NAMES, parseUniverse, sameMarket } from '../../lib/terminalData'
import { eventStudy, marketOf, validEventDay, type History } from '../../lib/terminalMath'
import { ErrorLine, Field } from './controls'
import { input, percent, primary, useRun } from './form'

type Result = NonNullable<ReturnType<typeof eventStudy>>

export function EventStudy({ initial, initialDay }: { initial: string; initialDay: string }) {
  const ticker = initial || 'RELIANCE.NS'
  const [symbol, setSymbol] = useState(ticker)
  const [benchmark, setBenchmark] = useState(marketOf(ticker) === 'IN' ? '^NSEI' : 'SPY')
  const [timing, setTiming] = useState('after')
  const { result, error, busy, run } = useRun<{ stats: Result; histories: History[] }>()

  const study = (date: string) => run(async () => {
    const symbols = [parseUniverse(symbol, 1)[0], parseUniverse(benchmark, 1)[0]]
    sameMarket(symbols)
    if (symbols[0] === symbols[1]) throw new Error('Choose a different benchmark.')
    if (!validEventDay(date)) throw new Error('Enter a valid announcement date in YYYY-MM-DD format.')
    const { histories, missing } = await loadHistories(symbols)
    if (missing.length) throw new Error(`No daily history for ${missing.join(', ')}.`)
    const stats = eventStudy(histories[0], histories[1], date, timing === 'after')
    if (!stats) throw new Error('The study needs a common close before the event and a completed session after it. Check the date and the available history.')
    return { stats, histories }
  })

  return (
    <section className="space-y-4">
      <form className="card space-y-3 p-4" onSubmit={(event) => {
        event.preventDefault()
        void study(String(new FormData(event.currentTarget).get('announcement') ?? '').trim())
      }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field title="Asset"><input className={input} value={symbol} onChange={(event) => setSymbol(event.target.value)} /></Field>
          <Field title="Benchmark"><input className={input} value={benchmark} onChange={(event) => setBenchmark(event.target.value)} /></Field>
          <Field title="Announcement date"><input className={input} name="announcement" placeholder="YYYY-MM-DD" maxLength={10} defaultValue={initialDay} required /></Field>
          <Field title="When it was published"><select className={input} value={timing} onChange={(event) => setTiming(event.target.value)}>
            <option value="after">After market close</option><option value="before">Before open or during the session</option>
          </select></Field>
        </div>
        <button className={primary} disabled={busy}>{busy ? 'Loading…' : 'Measure reaction'}</button>
        <ErrorLine error={error} />
      </form>
      {result && (
        <div className="card overflow-x-auto p-4">
          <h2 className="font-semibold">Returns from the pre-event close</h2>
          <p className="mt-1 text-xs text-muted">Baseline close {result.stats.baseline} · first reaction session {result.stats.firstSession}.</p>
          <table className="num mt-3 w-full whitespace-nowrap text-left text-sm">
            <thead className="text-xs text-muted"><tr>{['Sessions', 'End date', 'Asset', 'Benchmark', 'Return spread'].map((label) => <th key={label} scope="col" className="pr-3">{label}</th>)}</tr></thead>
            <tbody>{result.stats.windows.map((row) => (
              <tr key={row.sessions} className="border-t border-line">
                <th scope="row" className="py-2">{row.sessions}</th><td>{row.end ?? 'Unavailable'}</td>
                <td>{percent(row.assetReturn, 2)}</td><td>{percent(row.benchmarkReturn, 2)}</td><td>{percent(row.relative, 2)}</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="mt-2 text-xs text-muted">
            {result.histories.map((history) => `${history.symbol}${history.source ? ` (${MARKET_SOURCE_NAMES[history.source]})` : ''}`).join(' · ')}.
            Windows need matching completed sessions. The spread describes what happened around the event. Other news may have moved prices over the same dates.
          </p>
        </div>
      )}
    </section>
  )
}
