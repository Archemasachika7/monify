// Research results for AI clients. They use the app's price history and the tested models in src/lib,
// never NSE data. Long price series are left out, so each answer holds calculated results only.
import { backtestVar, distribution, logReturns, pairAnalysis, volatility, volCone } from '../src/lib/quant'
import { completedBars, marketOf, parseSymbol, performance, type History } from '../src/lib/terminalMath'
import { walkForward, type RuleFamily } from '../src/lib/walkForward'
import { chart } from './market'

export class ResearchError extends Error {}

const WARNINGS = [
  'These are past results, not a forecast or investment advice.',
  'Prices may contain errors. Demergers may be unadjusted, and returns exclude reinvested dividends.',
]

/** Round every number so answers stay short and do not suggest false precision. */
function tidy<T>(value: T): T {
  if (typeof value === 'number') return (Number.isFinite(value) ? Number(value.toPrecision(6)) : null) as T
  if (Array.isArray(value)) return value.map(tidy) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, tidy(item)])) as T
  return value
}

export function checkSymbol(value: string) {
  const symbol = parseSymbol(value)
  if (!symbol) throw new ResearchError('Use a full symbol such as RELIANCE.NS, 500325.BO, AAPL or ^NSEI. Use search_stocks to find one.')
  return symbol
}

async function load(value: string): Promise<History & { bars: ReturnType<typeof completedBars> }> {
  const symbol = checkSymbol(value)
  const result = await chart(symbol, '2Y').catch(() => { throw new ResearchError(`No price history is available for ${symbol}.`) })
  const bars = completedBars(result.bars, marketOf(symbol))
  if (bars.length < 61) throw new ResearchError(`${symbol} needs at least 61 completed sessions. It has ${bars.length}.`)
  return { symbol, bars, source: result.source }
}

const period = ({ symbol, source, bars }: Awaited<ReturnType<typeof load>>) => ({
  symbol, source, from: bars[0].day, to: bars[bars.length - 1].day, sessions: bars.length,
})

export async function analyzeStock(value: string) {
  const history = await load(value)
  const { bars } = history
  const closes = bars.map((bar) => bar.close)
  const last = closes[closes.length - 1]
  const change = (sessions: number) => (closes.length > sessions ? last / closes[closes.length - 1 - sessions] - 1 : null)
  const returns = logReturns(bars)
  const shape = distribution(returns)
  const test = backtestVar(returns, bars.slice(1).map((bar) => bar.day))
  const year = performance(closes.slice(-253))
  return tidy({
    ...period(history),
    units: 'Returns, volatility and drawdowns are fractions: 0.12 means 12%.',
    close: last,
    return: { sessions20: change(20), sessions63: change(63), sessions252: change(252) },
    pastYear: { sessions: Math.min(252, closes.length - 1), annualVolatility: year.annualVol, maxDrawdown: year.maxDrawdown },
    volatility20: {
      annualized: volatility(bars, 20, 'yangZhang'),
      percentileOfOwnHistory: volCone(bars, [20])[0]?.percentile ?? null,
    },
    tails: shape && { skew: shape.skew, excessKurtosis: shape.excessKurtosis, worstDay: shape.worst, bestDay: shape.best },
    var95Test: test && {
      daysTested: test.n, breaches: test.breaches, expected: test.expected, kupiecPValue: test.pValue,
      result: test.pValue < 0.05 ? 'rejected' : 'not rejected',
    },
    warnings: [...WARNINGS, ...(test ? [] : ['There is not enough history to test the VaR model.'])],
  })
}

export async function comparePair(first: string, second: string) {
  const [a, b] = [checkSymbol(first), checkSymbol(second)]
  if (a === b) throw new ResearchError('Choose two different stocks.')
  if (marketOf(a) !== marketOf(b)) throw new ResearchError('Both stocks must trade in the same market.')
  const histories = await Promise.all([load(a), load(b)])
  const result = pairAnalysis(histories[0], histories[1])
  if (!result) throw new ResearchError('These stocks need at least 120 shared sessions.')
  const { zScores, ...rest } = result
  return tidy({
    stocks: histories.map(period), ...rest,
    halfLife: rest.verdict === 'none' ? null : rest.halfLife,
    latestZScore: zScores[zScores.length - 1].value,
    warnings: [...WARNINGS, 'The hedge ratio uses the whole period, so this is not a backtest.',
      ...(rest.verdict === 'none' ? ['No cointegration was found. A large z-score does not mean the gap will close.'] : [])],
  })
}

export async function backtestRule(value: string, family: RuleFamily, costBps: number) {
  const history = await load(value)
  const result = walkForward(history.bars, family, costBps)
  if (!result) throw new ResearchError('This test needs at least 247 completed sessions.')
  return tidy({
    ...period(history), family, costBpsPerTrade: costBps,
    units: 'Returns, volatility and drawdowns are fractions: 0.12 means 12%.',
    outOfSampleSessions: result.sessions, rulesTriedPerFold: result.candidates, trades: result.switches,
    strategy: result.strategy, buyAndHold: result.benchmark, strategyWithDoubleCosts: result.stress,
    folds: result.folds.map(({ testFrom, testTo, rule, outOfSample, baseline }) => ({ testFrom, testTo, rule, outOfSample, buyAndHold: baseline })),
    warnings: [...WARNINGS, 'Trying many stocks or rules and keeping the best one makes results look better than they are.',
      'This test does not include taxes, trading limits or companies that were delisted.'],
  })
}
