import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { defaultPeer } from '../../lib/desk'
import { sym as currencySign } from '../../lib/money'
import {
  backtestVar, blackScholes, bootstrapPaths, correlationMatrix, distribution, impliedVol, logReturns,
  pairAnalysis, rollingVol, volatility, volCone, VOL_MODELS,
} from '../../lib/quant'
import { UNIVERSES } from '../../lib/terminalData'
import { marketOf, type DailyBar, type History } from '../../lib/terminalMath'
import { useHistories } from '../../lib/useHistories'
import { Histogram, Plot } from './charts'
import { Choice, Empty, Note, Sized, Stats } from './ui'

const pct = (value: number | null, digits = 1) => (value === null ? '—' : `${value < 0 ? '−' : ''}${Math.abs(value * 100).toFixed(digits)}%`)
const num = (value: number, digits = 2) => `${Number(value.toFixed(digits)) < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)}`
const short = (symbol: string) => symbol.replace(/\.(NS|BO)$/, '')

function WithHistory({ symbol, children }: { symbol: string; children: (history: History) => ReactNode }) {
  const state = useHistories(symbol)
  if (!state) return <Empty busy>Loading {symbol}…</Empty>
  if (state.error) return <Empty>{state.error}</Empty>
  return <>{children(state.histories[0])}</>
}

// ── VOL ──

export function VolPanel({ symbol }: { symbol: string }) {
  return <WithHistory symbol={symbol}>{(history) => <Vol bars={history.bars} />}</WithHistory>
}

function Vol({ bars }: { bars: DailyBar[] }) {
  const [view, setView] = useState<'cone' | 'history' | 'models'>('cone')
  const cone = useMemo(() => volCone(bars), [bars])
  const rolling = useMemo(() => rollingVol(bars, 20, 'yangZhang'), [bars])
  const now = cone.find((point) => point.window === 20)
  if (!now || cone.length < 2) return <Empty>Volatility needs about 60 completed sessions. This stock has {bars.length}.</Empty>
  return (
    <div className="desk-fill">
      <div className="desk-tools">
        <p className="desk-readout"><b>{pct(now.now)}</b><span>20-session volatility, above {Math.round(now.percentile * 100)}% of its readings</span></p>
        <Choice label="Volatility view" value={view} onChange={setView}
          options={[{ value: 'cone', label: 'Cone' }, { value: 'history', label: 'History' }, { value: 'models', label: 'Models' }]} />
      </div>
      {view === 'models' ? (
        <div className="desk-scroll">
          <table className="desk-table">
            <thead><tr><th scope="col">Estimator</th><th scope="col">20 days</th><th scope="col">60 days</th></tr></thead>
            <tbody>{VOL_MODELS.map((model) => (
              <tr key={model.id}>
                <th scope="row">{model.label}<small>{model.note}</small></th>
                <td>{pct(volatility(bars, 20, model.id))}</td><td>{pct(volatility(bars, 60, model.id))}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <Sized>
          {(width, height) => view === 'cone' ? (
            <Plot width={width} height={height} ariaLabel="Volatility now against its historical range, by window length" format={(v) => pct(v, 0)}
              labels={cone.map((point) => `${point.window} days`)}
              series={[
                { name: 'Now', color: 'var(--series-2)', values: cone.map((point) => point.now) },
                { name: 'Median', color: 'var(--series-1)', values: cone.map((point) => point.median), dashed: true },
              ]}
              bands={[
                { name: 'Full range', low: cone.map((p) => p.min), high: cone.map((p) => p.max), opacity: 0.12 },
                { name: 'Middle half', low: cone.map((p) => p.q25), high: cone.map((p) => p.q75), opacity: 0.22 },
              ]} />
          ) : (
            <Plot width={width} height={height} ariaLabel="20-session Yang-Zhang volatility over time" format={(v) => pct(v, 0)}
              labels={rolling.map((point) => point.day)}
              series={[{ name: '20-session volatility', color: 'var(--series-1)', values: rolling.map((point) => point.value) }]} />
          )}
        </Sized>
      )}
      <Note>Annualized. The cone and history use Yang-Zhang, which includes overnight gaps. Rolling windows overlap, so the cone has fewer independent readings than it appears.</Note>
    </div>
  )
}

// ── DIST ──

export function TailPanel({ symbol }: { symbol: string }) {
  return <WithHistory symbol={symbol}>{(history) => <Tail bars={history.bars} />}</WithHistory>
}

function Tail({ bars }: { bars: DailyBar[] }) {
  const [view, setView] = useState<'shape' | 'test'>('test')
  const { shape, test } = useMemo(() => {
    const returns = logReturns(bars)
    return { shape: distribution(returns), test: backtestVar(returns, bars.slice(1).map((bar) => bar.day)) }
  }, [bars])
  if (!shape) return <Empty>Tail risk needs at least 60 daily returns with some movement. This stock has {Math.max(0, bars.length - 1)}.</Empty>
  const rejected = test !== null && test.pValue < 0.05
  return (
    <div className="desk-fill">
      <div className="desk-tools">
        <p className="desk-readout">
          {view === 'test' && test
            ? <><b className={rejected ? 'desk-warn' : undefined}>{rejected ? 'VaR model rejected' : 'VaR model not rejected'}</b><span>{test.breaches} breaches, {test.expected.toFixed(1)} expected</span></>
            : <><b>{shape.beyond3} days</b><span>moved more than 3 standard deviations. A normal curve expects {shape.normalBeyond3.toFixed(1)}.</span></>}
        </p>
        <Choice label="Tail risk view" value={view} onChange={setView} options={[{ value: 'test', label: 'VaR test' }, { value: 'shape', label: 'Shape' }]} />
      </div>
      {view === 'test' && !test
        ? <Empty>The VaR test needs at least 310 daily returns. This stock has {bars.length - 1}. Switch to Shape.</Empty>
        : (
          <Sized>
            {(width, height) => view === 'shape' || !test
              ? <Histogram width={width} height={height} bins={shape.bins} ariaLabel="Daily returns compared with a normal curve" />
              : (
                <Plot width={width} height={height} ariaLabel="Daily returns against the VaR limit forecast the day before" format={(v) => pct(v)}
                  labels={test.points.map((point) => point.day)} includeZero
                  series={[
                    { name: 'Daily return', color: 'var(--series-1)', values: test.points.map((point) => point.actual) },
                    { name: '95% VaR limit', color: 'var(--series-2)', values: test.points.map((point) => point.limit) },
                  ]}
                  marks={{ name: 'Breach', points: test.points.flatMap((point, index) => (point.breach ? [{ index, value: point.actual }] : [])) }} />
              )}
          </Sized>
        )}
      <Stats items={[
        ['Skew', num(shape.skew), 'Negative means the larger surprises were falls'],
        ['Excess kurtosis', num(shape.excessKurtosis), 'Above zero means fatter tails than a normal curve'],
        ['Worst day', pct(shape.worst)],
        ['Kupiec p-value', test ? (test.pValue < 0.001 ? '<0.001' : test.pValue.toFixed(3)) : '—', 'Below 0.05 rejects the VaR model'],
      ]} />
      <Note>Each limit uses only the 250 returns before that day. Kupiec’s test checks how many breaches occur, not whether they cluster. Passing does not prove the model is right.</Note>
    </div>
  )
}

// ── MC ──

const HORIZONS = [{ value: 21, label: '1M' }, { value: 63, label: '3M' }, { value: 126, label: '6M' }]

type ScenarioResult = NonNullable<ReturnType<typeof bootstrapPaths>>
type ScenarioRequest = { returns: number[]; horizon: number; keepDrift: boolean }
type AndroidQuant = { scenarios(input: ScenarioRequest): Promise<ScenarioResult> }

function androidQuant() {
  // Capacitor injects this plugin before the Android WebView loads KellyOS.
  const native = window as Window & { Capacitor?: { Plugins?: { MonifyQuant?: AndroidQuant } } }
  return native.Capacitor?.Plugins?.MonifyQuant
}

export function ScenarioPanel({ symbol }: { symbol: string }) {
  return <WithHistory symbol={symbol}>{(history) => <Scenarios bars={history.bars} />}</WithHistory>
}

function Scenarios({ bars }: { bars: DailyBar[] }) {
  const [horizon, setHorizon] = useState(63)
  const [drift, setDrift] = useState<'none' | 'past'>('none')
  const [native, setNative] = useState<{ request: ScenarioRequest; result: ScenarioResult | null; rust: boolean } | null>(null)
  const returns = useMemo(() => logReturns(bars), [bars])
  const request = useMemo(() => ({ returns, horizon, keepDrift: drift === 'past' }), [returns, horizon, drift])
  const plugin = androidQuant()
  const browserResult = useMemo(() => plugin ? null : bootstrapPaths(returns, request), [plugin, returns, request])
  useEffect(() => {
    if (!plugin || request.returns.length < 100) return
    let active = true
    void plugin.scenarios(request).then(
      (result) => { if (active) setNative({ request, result, rust: true }) },
      () => { if (active) setNative({ request, result: bootstrapPaths(request.returns, request), rust: false }) },
    )
    return () => { active = false }
  }, [plugin, request])

  if (returns.length < 100) return <Empty>Scenarios need at least 100 daily returns. This stock has {returns.length}.</Empty>
  const current = native?.request === request ? native : null
  const result = plugin ? current?.result : browserResult
  return (
    <div className="desk-fill">
      <div className="desk-tools">
        <Choice label="Horizon" value={horizon} options={HORIZONS} onChange={setHorizon} />
        <Choice label="Average return" value={drift} onChange={setDrift} options={[{ value: 'none', label: 'No trend' }, { value: 'past', label: 'Past trend' }]} />
      </div>
      {result
        ? <ScenarioResults result={result} spot={bars[bars.length - 1].close} count={returns.length} keepDrift={request.keepDrift} rust={current?.rust ?? false} />
        : <Empty busy={Boolean(plugin && !current)}>{plugin && !current ? 'Calculating scenarios.' : 'Scenarios could not be calculated.'}</Empty>}
    </div>
  )
}

function ScenarioResults({ result, spot, count, keepDrift, rust }: {
  result: ScenarioResult; spot: number; count: number; keepDrift: boolean; rust: boolean
}) {
  const level = (key: 'p5' | 'p25' | 'p50' | 'p75' | 'p95') => result.bands.map((band) => band[key] * spot)
  return (
    <>
      <Sized>
        {(width, height) => (
          <Plot width={width} height={height} ariaLabel={`Range of simulated prices over ${result.horizon} sessions`}
            format={(v) => v.toLocaleString('en-IN', { maximumFractionDigits: v < 100 ? 1 : 0 })}
            labels={result.bands.map((_, i) => (i ? `Day ${i}` : 'Today'))}
            series={[{ name: 'Median', color: 'var(--series-1)', values: level('p50') }]}
            bands={[
              { name: '5th to 95th', low: level('p5'), high: level('p95'), opacity: 0.12 },
              { name: '25th to 75th', low: level('p25'), high: level('p75'), opacity: 0.22 },
            ]} />
        )}
      </Sized>
      <Stats items={[
        ['Paths ending lower', pct(result.chanceOfLoss, 0)],
        ['Paths falling 10% from a peak', pct(result.chanceOfDrawdown10, 0)],
        ['95% VaR', pct(result.var95), 'Loss exceeded in 5% of simulated paths'],
        ['95% shortfall', pct(result.shortfall95), 'Average loss in the worst 5% of paths'],
      ]} />
      <Note>
        {result.paths.toLocaleString('en-IN')} paths built from {count} past returns, in runs averaging 10 days.
        {rust && ' Calculated on this device with Rust.'}
        {' This is a scenario range, not a forecast: it cannot contain a shock worse than its history.'}
        {keepDrift && ' Past trend assumes the recent average return continues, which is often wrong.'}
      </Note>
    </>
  )
}

// ── PAIR ──

export function PairPanel({ symbol, peer }: { symbol: string; peer: string }) {
  const other = peer || defaultPeer(symbol)
  const state = useHistories(`${symbol},${other}`)
  const result = useMemo(() => {
    if (!state || state.histories.length !== 2 || marketOf(symbol) !== marketOf(other)) return null
    return pairAnalysis(state.histories[0], state.histories[1])
  }, [state, symbol, other])
  if (marketOf(symbol) !== marketOf(other)) return <Empty>Both tickers must trade in the same market. Try HDFCBANK ICICIBANK PAIR.</Empty>
  if (!state) return <Empty busy>Loading {short(symbol)} and {short(other)}…</Empty>
  if (state.error) return <Empty>{state.error}</Empty>
  if (!result) return <Empty>Pairs need at least 120 shared sessions.</Empty>
  const z = result.zScores[result.zScores.length - 1].value
  const verdict = { cointegrated: 'Cointegrated at 5%', weak: 'Weak evidence (10%)', none: 'No cointegration found' }[result.verdict]
  return (
    <div className="desk-fill">
      <p className="desk-readout">
        <b className={result.verdict === 'cointegrated' ? undefined : 'desk-warn'}>{verdict}</b>
        <span>{short(symbol)} against {short(other)}, spread z-score {num(z)}</span>
      </p>
      <Sized>
        {(width, height) => (
          <Plot width={width} height={height} ariaLabel={`Spread z-score of ${symbol} against ${other}`} format={(v) => num(v, 1)}
            labels={result.zScores.map((point) => point.day)}
            series={[{ name: 'Spread z-score', color: 'var(--series-1)', values: result.zScores.map((point) => point.value) }]}
            thresholds={[{ value: 2, label: '+2' }, { value: 0, label: 'Mean' }, { value: -2, label: '−2' }]} />
        )}
      </Sized>
      <Stats items={[
        ['Hedge ratio (log)', num(result.hedgeRatio), `${short(symbol)}’s log price change per unit of log price change in ${short(other)}`],
        ['ADF statistic', `${num(result.tStat)} (5%: ${num(result.critical.five)})`, 'Below the 5% value suggests the spread returns to its mean'],
        ['Half-life', result.halfLife === null || result.verdict === 'none' ? '—' : `${result.halfLife.toFixed(0)} days`, 'Shown only with some evidence of mean reversion'],
        ['Return correlation', result.correlation === null ? '—' : num(result.correlation)],
      ]} />
      <Note>
        {result.observations} shared sessions, {result.from} to {result.to}. The hedge ratio and z-scores use the whole period, so past signals here are not a backtest.
        {result.verdict === 'none' && ' Without cointegration, a large z-score is not a sign the gap will close.'} Swapping the two tickers can change the result.
      </Note>
    </div>
  )
}

// ── CORR ──

export function CorrPanel({ symbol, onPick }: { symbol: string; onPick: (symbol: string) => void }) {
  const market = marketOf(symbol)
  const universe = useMemo(() => {
    const base: readonly string[] = market === 'IN' ? UNIVERSES.India : UNIVERSES.US
    return (base.includes(symbol) ? base : [symbol, ...base.slice(0, 11)]).join(',')
  }, [market, symbol])
  const state = useHistories(universe, true)
  const result = useMemo(() => (state ? correlationMatrix(state.histories) : null), [state])
  const [cell, setCell] = useState<[number, number] | null>(null)
  if (!state) return <Empty busy>Loading 12 price histories…</Empty>
  if (state.error) return <Empty>{state.error}</Empty>
  if (!result) return <Empty>These stocks do not share enough sessions to compare.</Empty>
  const n = result.symbols.length
  const active = cell && cell[0] < n && cell[1] < n ? cell : null
  return (
    <div className="desk-fill">
      <p className="desk-readout" aria-live="polite">
        {active
          ? <><b>{num(result.matrix[active[0]][active[1]])}</b><span>{short(result.symbols[active[0]])} and {short(result.symbols[active[1]])}</span></>
          : <><b>{num(result.average)}</b><span>average correlation. Lower means holdings move more independently.</span></>}
      </p>
      <div className="desk-scroll" onPointerLeave={() => setCell(null)}>
        <table className="desk-matrix" aria-label="Daily return correlations">
          <thead><tr><td />{result.symbols.map((name) => <th key={name} scope="col"><span>{short(name)}</span></th>)}</tr></thead>
          <tbody>{result.matrix.map((row, i) => (
            <tr key={result.symbols[i]}>
              <th scope="row"><button type="button" onClick={() => onPick(result.symbols[i])} className={result.symbols[i] === symbol ? 'is-active' : undefined}>{short(result.symbols[i])}</button></th>
              {row.map((value, j) => (
                <td key={result.symbols[j]} onPointerEnter={() => setCell([i, j])}
                  style={i === j ? undefined : { background: `color-mix(in oklab, var(${value < 0 ? '--series-2' : '--series-1'}) ${Math.round(Math.abs(value) * 85)}%, var(--neutral-cell))` }}>
                  {i === j ? '' : value.toFixed(2).replace('-', '−').replace('0.', '.')}
                </td>
              ))}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <Note>
        {result.sessions} shared daily returns, {result.from} to {result.to}. Similar stocks are grouped together. Correlations often rise in a selloff.
        {!!state.missing.length && ` No data for ${state.missing.map(short).join(', ')}.`}
      </Note>
    </div>
  )
}

// ── OV ──

export function OptionPanel({ symbol }: { symbol: string }) {
  return <WithHistory symbol={symbol}>{(history) => <OptionForm key={symbol} symbol={symbol} bars={history.bars} />}</WithHistory>
}

function OptionForm({ symbol, bars }: { symbol: string; bars: DailyBar[] }) {
  const close = bars[bars.length - 1].close
  const step = close > 5000 ? 50 : close > 1000 ? 20 : close > 250 ? 10 : 5
  const realized = volatility(bars, 20, 'yangZhang') ?? 0.25
  const market = marketOf(symbol)
  const sign = currencySign(market === 'IN' ? 'INR' : 'USD')
  const [kind, setKind] = useState<'call' | 'put'>('call')
  const [form, setForm] = useState({
    spot: close.toFixed(2), strike: String(Math.max(step, Math.round(close / step) * step)), days: '30',
    vol: (realized * 100).toFixed(1), rate: market === 'IN' ? '6.0' : '4.0', price: '',
  })
  const read = (value: string) => (value.trim() === '' ? NaN : Number(value))
  const input = { spot: read(form.spot), strike: read(form.strike), days: read(form.days), rate: read(form.rate) / 100, kind }
  const vol = read(form.vol) / 100
  const value = blackScholes({ ...input, vol })
  const marketPrice = read(form.price)
  const implied = Number.isFinite(marketPrice) ? impliedVol(marketPrice, input) : null
  const field = (key: keyof typeof form, label: string) => (
    <label key={key}>{label}
      <input inputMode="decimal" value={form[key]} onChange={(event) => setForm((old) => ({ ...old, [key]: event.target.value }))} />
    </label>
  )
  const levels = value ? Array.from({ length: 61 }, (_, i) => input.spot * (0.8 + i * 0.4 / 60)) : []
  const payoff = (spot: number) => Math.max(0, kind === 'call' ? spot - input.strike : input.strike - spot) - (value?.price ?? 0)

  return (
    <div className="desk-fill">
      <div className="desk-tools">
        <p className="desk-readout"><b>{value ? `${sign}${value.price.toFixed(2)}` : '—'}</b><span>model value per share</span></p>
        <Choice label="Option type" value={kind} onChange={setKind} options={[{ value: 'call', label: 'Call' }, { value: 'put', label: 'Put' }]} />
      </div>
      <div className="desk-form">
        {field('spot', 'Spot')}{field('strike', 'Strike')}{field('days', 'Days left')}
        {field('vol', 'Volatility %')}{field('rate', 'Rate %')}{field('price', 'Market price')}
      </div>
      {!value ? <Empty>Enter a positive spot, strike, days left and volatility, plus a rate.</Empty> : (
        <>
          <Stats items={[
            ['Delta', num(value.delta, 3), 'Change in value for a 1-point move in the stock'],
            ['Gamma', value.gamma.toFixed(5), 'Change in delta for a 1-point move'],
            ['Theta per day', num(value.theta), 'Change in value as one calendar day passes'],
            ['Vega per 1%', value.vega.toFixed(2), 'Change in value for one volatility point'],
            ['Model chance in the money', pct(value.chanceInMoney, 0), 'Risk-neutral probability, not a real-world forecast'],
            ['Implied volatility', implied !== null ? pct(implied) : form.price ? 'No solution' : 'Enter a price', 'Volatility that matches the market price'],
          ]} />
          <Sized minHeight={110}>
            {(width, height) => (
              <Plot width={width} height={height} ariaLabel={`Profit and loss of one long ${kind} by stock price`} includeZero
                format={(v) => v.toLocaleString('en-IN', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 })}
                labels={levels.map((level) => level.toFixed(level < 100 ? 1 : 0))}
                series={[
                  { name: 'At expiry', color: 'var(--series-1)', values: levels.map(payoff) },
                  { name: 'Today', color: 'var(--series-2)', values: levels.map((spot) => (blackScholes({ ...input, spot, vol })?.price ?? value.price) - value.price) },
                ]}
                thresholds={[{ value: 0, label: 'No gain or loss' }]} />
            )}
          </Sized>
        </>
      )}
      <Note>European Black-Scholes without dividends, buying one share’s option at the model value. Volatility starts from 20-session history, not the options market. Check the rate.</Note>
    </div>
  )
}
