import { useState } from 'react'
import { compareHistories, marketOf, type History } from '../../lib/terminalMath'
import { loadHistories, MARKET_SOURCE_NAMES, parseUniverse, sameMarket } from '../../lib/terminalData'
import { LineChart } from '../gym/LineChart'
import { ErrorLine, Field, Metrics } from './controls'
import { decimal, input, percent, primary, useRun } from './form'

type Comparison = NonNullable<ReturnType<typeof compareHistories>>

export function Compare({ initial }: { initial: string }) {
  const initialSymbol = initial || 'RELIANCE.NS'
  const [asset, setAsset] = useState(initialSymbol)
  const [benchmark, setBenchmark] = useState(marketOf(initialSymbol) === 'IN' ? '^NSEI' : 'SPY')
  const [sessions, setSessions] = useState(126)
  const { result, error, busy, run } = useRun<{ stats: Comparison; series: History[] }>()

  const compare = () => run(async () => {
    const symbols = [parseUniverse(asset, 1)[0], parseUniverse(benchmark, 1)[0]]
    sameMarket(symbols)
    if (symbols[0] === symbols[1]) throw new Error('Choose two different symbols.')
    const { histories, missing } = await loadHistories(symbols)
    if (missing.length) throw new Error(`No daily history for ${missing.join(', ')}.`)
    const stats = compareHistories(histories[0], histories[1], sessions)
    if (!stats) throw new Error('At least 20 aligned daily returns are required.')
    return { stats, series: histories }
  })

  return (
    <section className="space-y-4">
      <form className="card space-y-3 p-4" onSubmit={(event) => { event.preventDefault(); void compare() }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field title="Asset"><input className={input} value={asset} onChange={(event) => setAsset(event.target.value)} /></Field>
          <Field title="Benchmark or peer"><input className={input} value={benchmark} onChange={(event) => setBenchmark(event.target.value)} /></Field>
          <Field title="Lookback"><select className={input} value={sessions} onChange={(event) => setSessions(Number(event.target.value))}>
            {[63, 126, 252].map((value) => <option key={value} value={value}>{value} sessions</option>)}
          </select></Field>
        </div>
        <button className={primary} disabled={busy}>{busy ? 'Loading…' : 'Compare returns'}</button>
        <ErrorLine error={error} />
      </form>
      {result && (
        <>
          <Metrics data={[
            ['Asset return', percent(result.stats.assetReturn)], ['Benchmark return', percent(result.stats.benchmarkReturn)],
            ['Return spread', percent(result.stats.assetReturn - result.stats.benchmarkReturn)],
            ['Daily correlation', decimal(result.stats.correlation)], ['Beta vs benchmark', decimal(result.stats.beta)],
            ['Ann. tracking error', percent(result.stats.trackingError)],
          ]} />
          <div className="card space-y-2 p-4">
            <h2 className="font-semibold">Growth of 100</h2>
            <LineChart ariaLabel="Price series normalized to 100" height={180} series={result.series.map((series, i) => ({
              label: `${series.symbol}${series.source ? ` · ${MARKET_SOURCE_NAMES[series.source]}` : ''}`,
              values: result.stats.rebased[i], className: i === 0 ? 'stroke-accent' : 'stroke-muted', dashed: i > 0,
            }))} />
            <p className="text-xs text-muted">{result.stats.from} to {result.stats.to} · {result.stats.sessions} paired daily returns. Price returns exclude reinvested dividends. Tracking error is the annualized volatility of the return difference.</p>
          </div>
        </>
      )}
    </section>
  )
}
