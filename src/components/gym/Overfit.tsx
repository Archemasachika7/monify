import { useMemo, useState } from 'react'
import { newSeed, normal, rng } from '../../lib/gym'
import { LineChart } from './LineChart'

// Every "market" here is a pure random walk: no strategy can have a real edge.
// Search many moving-average rules on the first 60%, keep the best, then test it on the rest.
// The best in-sample result is luck that disappears out of sample: multiple-testing bias.
const DAYS = 750
const SPLIT = Math.floor(DAYS * 0.6)
const FASTS = [2, 3, 5, 8, 10, 13, 15, 20]
const SLOWS = [25, 30, 40, 50, 60, 80, 100, 120, 150, 200]
const RULES = FASTS.flatMap((fa) => SLOWS.flatMap((sl) => [{ fa, sl, dir: 1 }, { fa, sl, dir: -1 }])) // 160 rules
const TRIALS = [1, 10, 40, 160]

function market(seed: number) {
  const r = rng(seed)
  const px = [100]
  for (let i = 1; i < DAYS; i++) px.push(px[i - 1] * Math.exp(0.012 * normal(r)))
  return px
}
function sma(px: number[], n: number) {
  const out = new Array<number>(px.length).fill(NaN)
  let s = 0
  for (let i = 0; i < px.length; i++) { s += px[i]; if (i >= n) s -= px[i - n]; if (i >= n - 1) out[i] = s / n }
  return out
}
// Daily strategy returns: dir = 1 holds long when fast > slow; dir = -1 holds long when fast < slow. Signal from yesterday.
function run(px: number[], fa: number, sl: number, dir: number) {
  const f = sma(px, fa), s = sma(px, sl)
  const rets = new Array<number>(px.length).fill(0)
  for (let i = 1; i < px.length; i++) {
    const on = Number.isFinite(s[i - 1]) && (dir === 1 ? f[i - 1] > s[i - 1] : f[i - 1] < s[i - 1])
    rets[i] = on ? px[i] / px[i - 1] - 1 : 0
  }
  return rets
}
function sharpe(rets: number[]) {
  const n = rets.length
  const m = rets.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / n)
  return sd === 0 ? 0 : (m / sd) * Math.sqrt(252)
}
const equity = (rets: number[]) => rets.reduce<number[]>((acc, r) => { acc.push(acc[acc.length - 1] * (1 + r)); return acc }, [100]).slice(1)

function bestOf(seed: number, trials: number) {
  const px = market(seed)
  const order = rng(seed + 7)
  const rules = [...RULES].map((x) => ({ x, k: order() })).sort((a, b) => a.k - b.k).slice(0, trials).map((y) => y.x)
  let best = { rule: rules[0], is: -Infinity, rets: [] as number[] }
  for (const rule of rules) {
    const rets = run(px, rule.fa, rule.sl, rule.dir)
    const s = sharpe(rets.slice(1, SPLIT))
    if (s > best.is) best = { rule, is: s, rets }
  }
  return { px, ...best, oos: sharpe(best.rets.slice(SPLIT)) }
}

export function Overfit() {
  const [seed, setSeed] = useState(newSeed)
  const [trials, setTrials] = useState(160)
  const one = useMemo(() => bestOf(seed, trials), [seed, trials])
  const [many, setMany] = useState<{ trials: number; is: number; oos: number }[] | null>(null)

  const repeat = () => {
    // 50 fresh random markets per trial count: average best in-sample Sharpe vs what it did next.
    const rows = TRIALS.map((t) => {
      let is = 0, oos = 0
      for (let k = 0; k < 50; k++) { const b = bestOf(seed + 1000 + k, t); is += b.is; oos += b.oos }
      return { trials: t, is: is / 50, oos: oos / 50 }
    })
    setMany(rows)
  }

  const r = one.rule
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card p-4">
        <p className="text-sm text-muted">This price series is <b className="text-ink">random by construction</b>, so no rule can truly predict it. We try moving-average crossover rules on the first 60% of the data, keep the best one, then see how it does on the remaining 40%.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Rules tried</span>
          {TRIALS.map((t) => (
            <button key={t} onClick={() => setTrials(t)} aria-pressed={trials === t}
              className={`num rounded-md border px-3 py-1.5 text-sm font-semibold ${trials === t ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-sunk'}`}>{t}</button>
          ))}
          <button onClick={() => { setSeed(newSeed()); setMany(null) }} className="ml-auto rounded-md bg-accent px-4 py-2 text-sm font-bold text-white">New random market</button>
        </div>
        <div className="mt-4">
          <LineChart split={SPLIT} ariaLabel="Equity of the best rule found in sample, compared with buy and hold" series={[
            { label: `Best rule: ${r.fa}/${r.sl}-day, ${r.dir === 1 ? 'long when fast is above' : 'long when fast is below'}`, values: equity(one.rets), className: 'stroke-accent' },
            { label: 'Buy and hold', values: one.px, className: 'stroke-muted', dashed: true },
          ]} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
          <div><dt className="text-xs text-muted">Sharpe in sample (where it was chosen)</dt><dd className="num text-2xl font-bold">{one.is.toFixed(2)}</dd></div>
          <div><dt className="text-xs text-muted">Sharpe out of sample (what you would have got)</dt><dd className="num text-2xl font-bold">{one.oos.toFixed(2)}</dd></div>
        </dl>
      </section>

      <aside className="space-y-4">
        <div className="card p-4">
          <h2 className="text-sm font-semibold">Repeat on 50 random markets</h2>
          {many ? (
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="pb-1 font-medium">Rules tried</th><th className="pb-1 font-medium">Avg Sharpe in</th><th className="pb-1 font-medium">Avg Sharpe out</th></tr></thead>
              <tbody className="num">{many.map((m) => <tr key={m.trials}><td className="py-1">{m.trials}</td><td className="font-semibold">{m.is.toFixed(2)}</td><td>{m.oos.toFixed(2)}</td></tr>)}</tbody>
            </table>
          ) : (
            <p className="mt-2 text-sm text-muted">See the pattern over many markets, not one lucky or unlucky run.</p>
          )}
          <button onClick={repeat} className="mt-3 rounded-md border border-line px-4 py-2 text-sm font-semibold hover:bg-sunk">{many ? 'Run again' : 'Run 200 searches'}</button>
        </div>
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">The lesson</h2>
          <p className="mt-2 text-muted">The more rules you try, the better the best one looks in sample, yet out of sample it stays near zero. Quant researchers guard against this with untouched hold-out data, walk-forward tests, and by discounting a result for how many ideas were tried before it (for example the deflated Sharpe ratio).</p>
        </div>
      </aside>
    </div>
  )
}
