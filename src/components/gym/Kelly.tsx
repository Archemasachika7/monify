import { useMemo, useState } from 'react'
import { newSeed, rng } from '../../lib/gym'
import { fmt, tone } from '../../lib/money'
import { LineChart } from './LineChart'

// Bet sizing on a coin that lands heads 60% of the time, paying even money. You have the edge;
// the question is only how much to bet. Kelly says 2p − 1 = 20% of your bankroll each flip.
const P = 0.6
const FLIPS = 100
const START = 10_000
const KELLY = 2 * P - 1
const RUNS = 2000

function path(flips: boolean[], f: number) {
  const out = [START]
  let w = START
  for (const h of flips) { w = Math.max(0, w + (h ? 1 : -1) * f * w); out.push(w) }
  return out
}
// Expected log growth per flip: the quantity Kelly maximises.
const growth = (f: number) => P * Math.log(1 + f) + (1 - P) * Math.log(Math.max(1 - f, 1e-12))

function monteCarlo(f: number, seed: number) {
  const r = rng(seed)
  const finals: number[] = []
  for (let k = 0; k < RUNS; k++) {
    let w = START
    for (let i = 0; i < FLIPS; i++) w = Math.max(0, w * (1 + (r() < P ? f : -f)))
    finals.push(w)
  }
  finals.sort((a, b) => a - b)
  return { median: finals[RUNS >> 1], lost: finals.filter((w) => w < START).length / RUNS, ruined: finals.filter((w) => w < START * 0.01).length / RUNS }
}

export function Kelly() {
  const [pct, setPct] = useState(35)
  const [seed, setSeed] = useState(newSeed)
  const f = pct / 100
  const flips = useMemo(() => { const r = rng(seed); return Array.from({ length: FLIPS }, () => r() < P) }, [seed])
  const mine = path(flips, f), kelly = path(flips, KELLY), dbl = path(flips, 2 * KELLY)
  const stats = useMemo(() => ({ mine: monteCarlo(f, seed + 1), kelly: monteCarlo(KELLY, seed + 1) }), [f, seed])
  const heads = flips.filter(Boolean).length

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card p-4">
        <p className="text-sm text-muted">A coin lands heads <b className="text-ink">60%</b> of the time and pays even money. You start with {fmt(START, 'INR', 0)} and bet a fixed share of your money on heads, {FLIPS} times. How much should you bet?</p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex min-w-64 flex-1 items-center gap-3">
            <span className="text-xs text-muted">Bet per flip</span>
            <input type="range" min={0} max={100} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="flex-1 accent-[var(--accent)]" aria-valuetext={`${pct}% of bankroll`} />
            <span className="num w-12 text-right text-sm font-bold">{pct}%</span>
          </label>
          <button onClick={() => setPct(20)} className="rounded-md border border-line px-3 py-1.5 text-sm font-semibold hover:bg-sunk">Set to Kelly (20%)</button>
          <button onClick={() => setSeed(newSeed())} className="rounded-md bg-accent px-4 py-2 text-sm font-bold text-white">Flip a new 100</button>
        </div>
        <p className="num mt-3 text-xs text-muted">This run: {heads} heads, {FLIPS - heads} tails. The vertical scale is logarithmic, so equal steps are equal percentage changes.</p>
        <div className="mt-2">
          <LineChart log ariaLabel="Bankroll over 100 flips for your bet size, Kelly and double Kelly" series={[
            { label: `You (${pct}%)`, values: mine, className: 'stroke-accent' },
            { label: 'Kelly (20%)', values: kelly, className: 'stroke-ink' },
            { label: 'Double Kelly (40%)', values: dbl, className: 'stroke-muted', dashed: true },
          ]} />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-sm">
          <div><dt className="text-xs text-muted">You end with</dt><dd className={`num font-bold ${tone(mine[FLIPS] - START)}`}>{fmt(mine[FLIPS], 'INR', 0)}</dd></div>
          <div><dt className="text-xs text-muted">Kelly ends with</dt><dd className={`num font-bold ${tone(kelly[FLIPS] - START)}`}>{fmt(kelly[FLIPS], 'INR', 0)}</dd></div>
          <div><dt className="text-xs text-muted">Growth per flip (yours)</dt><dd className={`num font-bold ${tone(growth(f))}`}>{(growth(f) * 100).toFixed(2)}%</dd></div>
        </dl>
      </section>

      <aside className="space-y-4">
        <div className="card p-4">
          <h2 className="text-sm font-semibold">Over {RUNS.toLocaleString('en-IN')} simulated players</h2>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="pb-1 font-medium" /><th className="pb-1 font-medium">You ({pct}%)</th><th className="pb-1 font-medium">Kelly</th></tr></thead>
            <tbody className="num">
              <tr><td className="py-1 text-xs text-muted">Median ending</td><td>{fmt(stats.mine.median, 'INR', 0)}</td><td>{fmt(stats.kelly.median, 'INR', 0)}</td></tr>
              <tr><td className="py-1 text-xs text-muted">Lost money</td><td>{(stats.mine.lost * 100).toFixed(1)}%</td><td>{(stats.kelly.lost * 100).toFixed(1)}%</td></tr>
              <tr><td className="py-1 text-xs text-muted">Lost 99%+</td><td>{(stats.mine.ruined * 100).toFixed(1)}%</td><td>{(stats.kelly.ruined * 100).toFixed(1)}%</td></tr>
            </tbody>
          </table>
        </div>
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">The lesson</h2>
          <p className="mt-2 text-muted">Having an edge is not enough. Bet too much and the losses compound faster than the wins: at 40% the typical player ends about where they started, and at 50% or more the typical player loses almost everything, even though every single bet is in their favour. Kelly maximises long-run growth; many professionals bet half-Kelly or less, giving up a little growth for much smaller swings.</p>
        </div>
      </aside>
    </div>
  )
}
