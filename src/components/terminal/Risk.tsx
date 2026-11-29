import { useState } from 'react'
import { api } from '../../lib/api'
import { downloadCsv, loadHistories, MARKET_SOURCE_NAMES, parseWeights } from '../../lib/terminalData'
import { portfolioRisk, type History } from '../../lib/terminalMath'
import { LineChart } from '../gym/LineChart'
import { ErrorLine, Field, Metrics } from './controls'
import { button, input, percent, primary, useRun } from './form'

type RiskResult = NonNullable<ReturnType<typeof portfolioRisk>>

export function Risk({ initialCurrency }: { initialCurrency: 'INR' | 'USD' }) {
  const [allocation, setAllocation] = useState(initialCurrency === 'USD'
    ? 'NVDA:35 SPY:25 GLD:20' : 'RELIANCE.NS:35 TCS.NS:25 GOLDBEES.NS:20')
  const [shock, setShock] = useState('-5')
  const [currency, setCurrency] = useState<string>(initialCurrency)
  const { result, error, busy, run } = useRun<{ stats: RiskResult; histories: History[]; weights: number[]; shock: number }>()

  const importPaper = () => run(async () => {
    const { holdings, funds } = await api.portfolio()
    const positions = holdings.filter((holding) => holding.currency === currency && holding.current > 0)
    if (!positions.length) throw new Error(`Your paper account has no ${currency} holdings. You can test the sample allocation.`)
    if (positions.length > 12) throw new Error('This analysis supports 12 holdings at a time. Enter a manual allocation for the positions to review.')
    const cash = funds.find((fund) => fund.currency === currency)?.cash ?? 0
    const total = cash + positions.reduce((sum, holding) => sum + holding.current, 0)
    if (cash < 0 || total <= 0) throw new Error('This analysis requires a positive balance and non-negative cash.')
    // Round down by less than one millionth of a percentage point per holding.
    setAllocation(positions.map((holding) => `${holding.symbol}:${Math.floor(holding.current / total * 1e8) / 1e6}`).join(' '))
    return undefined
  })

  const analyze = () => run(async () => {
    const positions = parseWeights(allocation)
    const shockValue = Number(shock)
    if (!shock.trim() || !Number.isFinite(shockValue) || shockValue < -100 || shockValue > 100) throw new Error('Enter a shock between −100% and +100%.')
    const { histories, missing } = await loadHistories(positions.map((position) => position.symbol))
    if (missing.length) throw new Error(`No daily history for ${missing.join(', ')}. Update the allocation and retry.`)
    const weights = positions.map((position) => position.weight)
    const stats = portfolioRisk(histories, weights, shockValue / 100)
    if (!stats) throw new Error('At least 30 common daily returns are required.')
    return { stats, histories, weights, shock: shockValue }
  })

  return (
    <section className="space-y-4">
      <form className="card space-y-3 p-4" onSubmit={(event) => { event.preventDefault(); void analyze() }}>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <Field title="Allocation in percent"><textarea className={input} rows={2} value={allocation} onChange={(event) => setAllocation(event.target.value)} /></Field>
          <Field title="Shock to each holding (%)"><input className={input} type="number" min={-100} max={100} step="any" value={shock} onChange={(event) => setShock(event.target.value)} /></Field>
        </div>
        <p className="text-xs text-muted">Use ticker:weight pairs in one market. Any unallocated weight is treated as cash.</p>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Paper account currency" value={currency} onChange={(event) => setCurrency(event.target.value)} className={button}><option>INR</option><option>USD</option></select>
          <button type="button" className={button} disabled={busy} onClick={() => void importPaper()}>Use my paper holdings</button>
          <button className={primary} disabled={busy}>{busy ? 'Loading…' : 'Calculate risk'}</button>
        </div>
        <ErrorLine error={error} />
      </form>
      {result && (
        <>
          <Metrics data={[
            ['Ann. volatility', percent(result.stats.annualVol)], ['1-day VaR (95%)', percent(result.stats.var95)],
            ['Expected shortfall (95%)', percent(result.stats.shortfall95)], ['Max drawdown', percent(result.stats.maxDrawdown)],
            ['Worst sampled day', percent(result.stats.worstReturn)], ['Portfolio shock', percent(result.stats.shockReturn)],
          ]} />
          <div className="card space-y-3 p-4">
            <h2 className="font-semibold">Current weights replayed on historical returns</h2>
            <LineChart height={150} ariaLabel="Historical simulation of current allocation" series={[{ label: 'Portfolio from 100', className: 'stroke-accent', values: result.stats.curve }]} />
            <p className="text-xs text-muted">{result.stats.sessions} aligned daily returns · {result.stats.tailSessions} down-tail observations · worst day {result.stats.worstDay}. The simulation holds these weights constant. Cash earns 0%.</p>
            <details className="text-xs text-muted">
              <summary className="cursor-pointer font-medium text-ink">What do VaR and expected shortfall measure?</summary>
              <p className="mt-1">VaR is the loss threshold of the worst 5% of sampled days. Expected shortfall is the average loss across those days. Both describe this historical sample. For the stress result, every risky asset moves by {result.shock}% and cash stays flat.</p>
            </details>
          </div>
          <div className="card overflow-x-auto p-4">
            <table className="num w-full text-left text-sm">
              <thead className="text-muted"><tr><th scope="col">Asset</th><th scope="col">Weight</th><th scope="col">Risk contribution</th><th scope="col">History</th></tr></thead>
              <tbody>
                {result.histories.map((history, i) => (
                  <tr key={history.symbol} className="border-t border-line">
                    <th scope="row" className="py-2 font-semibold">{history.symbol}</th><td>{percent(result.weights[i])}</td><td>{percent(result.stats.riskShares[i])}</td>
                    <td>{history.source ? MARKET_SOURCE_NAMES[history.source] : '—'}</td>
                  </tr>
                ))}
                <tr className="border-t border-line"><th className="py-2 font-medium" scope="row">Cash</th><td>{percent(Math.max(0, 1 - result.weights.reduce((sum, weight) => sum + weight, 0)))}</td><td>0%</td><td>—</td></tr>
              </tbody>
            </table>
            <button type="button" className={button + ' mt-3'} onClick={() => downloadCsv('monify-risk.csv', [
              ['Symbol', 'Weight', 'Share of variance', 'History source'],
              ...result.histories.map((history, i) => [history.symbol, result.weights[i], result.stats.riskShares[i], history.source]),
            ])}>Export exposures</button>
          </div>
        </>
      )}
    </section>
  )
}
