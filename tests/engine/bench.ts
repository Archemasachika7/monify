// Times the TypeScript models on the same prices as native/engine/examples/bench.rs.
import * as q from '../../src/lib/quant'
import { histories } from './fixture'

const data = histories()
const bars = data[0].bars
const returns = q.logReturns(bars)
const days = bars.slice(1).map((bar) => bar.day)

function time(name: string, run: () => unknown) {
  for (let i = 0; i < 3; i++) run()
  const times = Array.from({ length: 15 }, () => {
    const start = performance.now()
    run()
    return performance.now() - start
  }).sort((a, b) => a - b)
  console.log(`${name.padEnd(32)} ${times[7].toFixed(3).padStart(10)} ms`)
}

console.log(`TypeScript, Node ${process.version} (middle of 15 runs)`)
time('Volatility cone', () => q.volCone(bars))
time('VaR backtest', () => q.backtestVar(returns, days))
time('4,000 scenarios, 126 days', () => q.bootstrapPaths(returns, { horizon: 126 }))
time('100,000 scenarios, 126 days', () => q.bootstrapPaths(returns, { horizon: 126, paths: 100_000 }))
time('Pair test', () => q.pairAnalysis(data[0], data[1]))
time('Correlation, 12 stocks', () => q.correlationMatrix(data))
