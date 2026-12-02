import { useState } from 'react'
import { downloadCsv, loadHistories, MARKET_SOURCE_NAMES, parseUniverse } from '../../lib/terminalData'
import type { History } from '../../lib/terminalMath'
import { RULE_LABELS, walkForward, type RuleFamily } from '../../lib/walkForward'
import { LineChart } from '../gym/LineChart'
import { ErrorLine, Field, Metrics } from './controls'
import { button, decimal, input, percent, primary, useRun } from './form'

type Result = NonNullable<ReturnType<typeof walkForward>>

export function StrategyLab({ initial }: { initial: string }) {
  const [symbol, setSymbol] = useState(initial || 'RELIANCE.NS')
  const [family, setFamily] = useState<RuleFamily>('trend')
  const [cost, setCost] = useState('15')
  const { result, error, busy, run } = useRun<{ stats: Result; history: History; cost: number }>()

  const backtest = () => run(async () => {
    const ticker = parseUniverse(symbol, 1)[0]
    const costBps = Number(cost)
    if (!cost.trim() || !Number.isFinite(costBps) || costBps < 0 || costBps > 500) throw new Error('Enter a cost from 0 to 500 basis points per side.')
    const { histories } = await loadHistories([ticker])
    if (!histories.length) throw new Error(`No daily history for ${ticker}.`)
    const history = histories[0]
    const stats = walkForward(history.bars, family, costBps)
    if (!stats) throw new Error('This test requires at least 247 completed daily bars.')
    return { stats, history, cost: costBps }
  })

  return (
    <section className="space-y-4">
      <form className="card space-y-3 p-4" onSubmit={(event) => { event.preventDefault(); void backtest() }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field title="Ticker"><input className={input} value={symbol} onChange={(event) => setSymbol(event.target.value)} /></Field>
          <Field title="Rule family"><select className={input} value={family} onChange={(event) => setFamily(event.target.value as RuleFamily)}>
            {Object.entries(RULE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></Field>
          <Field title="Cost per buy or sell (bps)"><input className={input} type="number" min={0} max={500} step="any" value={cost} onChange={(event) => setCost(event.target.value)} /></Field>
        </div>
        <p className="text-xs text-muted">Pick the rule with the highest Sharpe ratio over 126 training sessions. Test it on the next 42, then roll forward. Each signal trades at the next open.</p>
        <button className={primary} disabled={busy}>{busy ? 'Loading…' : 'Run walk-forward test'}</button>
        <ErrorLine error={error} />
      </form>
      {result && (
        <>
          <Metrics data={[
            ['Test return', percent(result.stats.strategy.totalReturn)], ['Buy and hold', percent(result.stats.benchmark.totalReturn)],
            ['Return at double cost', percent(result.stats.stress.totalReturn)], ['Max drawdown', percent(result.stats.strategy.maxDrawdown)],
            ['Sharpe (0% hurdle)', decimal(result.stats.strategy.sharpe)], ['Buys and sells', String(result.stats.switches)],
          ]} />
          <div className="card space-y-2 p-4">
            <h2 className="font-semibold">Out-of-sample equity</h2>
            <LineChart height={180} ariaLabel="Walk-forward results compared with buy and hold and doubled costs" series={[
              { label: 'Walk-forward', values: result.stats.curve, className: 'stroke-accent' },
              { label: 'Buy and hold', values: result.stats.holdCurve, className: 'stroke-muted', dashed: true },
              { label: 'Same rules, double costs', values: result.stats.stressCurve, className: 'stroke-warn', dashed: true },
            ]} />
            <p className="text-xs text-muted">
              {result.history.symbol} · {result.history.source ? `${MARKET_SOURCE_NAMES[result.history.source]} · ` : ''}{result.stats.sessions} test sessions · {result.stats.candidates} candidate rules per fold · {result.cost} bps per buy or sell.
              The model holds the asset or cash. Returns exclude dividends, interest, taxes, and market impact beyond the cost setting. Any final open position is marked at the last close.
            </p>
          </div>
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
              <h2 className="font-semibold">Training and test windows</h2>
              <button type="button" className={button} onClick={() => downloadCsv('monify-walk-forward.csv', [
                ['Train start', 'Train end', 'Test start', 'Test end', 'Rule', 'Train Sharpe', 'Test return', 'Buy and hold'],
                ...result.stats.folds.map((fold) => [fold.trainFrom, fold.trainTo, fold.testFrom, fold.testTo, fold.rule, fold.trainSharpe, fold.outOfSample, fold.baseline]),
              ])}>Export folds</button>
            </div>
            <div className="overflow-x-auto">
              <table className="num w-full whitespace-nowrap text-left text-xs">
                <thead className="bg-sunk text-muted"><tr>{['Training dates', 'Test dates', 'Rule picked on training', 'Train Sharpe', 'Test return', 'Buy and hold'].map((key) => <th key={key} scope="col" className="px-3 py-2 font-medium">{key}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{result.stats.folds.map((fold) => (
                  <tr key={fold.testFrom}>
                    <td className="p-3">{fold.trainFrom} → {fold.trainTo}</td><td className="p-3">{fold.testFrom} → {fold.testTo}</td>
                    <td className="p-3">{fold.rule}</td><td className="p-3">{decimal(fold.trainSharpe)}</td><td className="p-3">{percent(fold.outOfSample)}</td><td className="p-3">{percent(fold.baseline)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
