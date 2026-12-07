import { useMemo, useState } from 'react'
import { newSeed } from '../../lib/gym'
import { curveStats, randomMarket, rotate, spread, type Rotation as Rule } from '../../lib/gymLab'
import { LineChart } from './LineChart'

// A momentum rotation on 30 made-up stocks: hold the top K by recent return in equal slots, rebalance on a
// schedule, pay costs on what you trade. The market is random, so any edge is luck. Idea from Market Lab.
const STOCKS = 30
const DAYS = 756
const SLOTS = [1, 3, 5, 10]
const LOOKBACKS = [{ v: 21, l: '1 month' }, { v: 63, l: '3 months' }, { v: 126, l: '6 months' }]
const EVERY = [{ v: 5, l: 'Weekly' }, { v: 21, l: 'Monthly' }, { v: 63, l: 'Quarterly' }]
const COSTS = [0, 10, 30]

const pct = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)}%`

function Pick<T extends number>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-24 text-xs text-muted">{label}</span>
      {options.map((o) => (
        <button key={o.v} onClick={() => onChange(o.v)} aria-pressed={value === o.v}
          className={`num rounded-md border px-2.5 py-1 text-sm font-semibold ${value === o.v ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-sunk'}`}>{o.l}</button>
      ))}
    </div>
  )
}

export function Rotation() {
  const [seed, setSeed] = useState(newSeed)
  const [rule, setRule] = useState<Rule>({ slots: 3, lookback: 63, every: 21, costBps: 10 })
  const [many, setMany] = useState<ReturnType<typeof spread> | null>(null)
  const set = (change: Partial<Rule>) => { setRule((r) => ({ ...r, ...change })); setMany(null) }
  const one = useMemo(() => {
    const closes = randomMarket(seed, STOCKS, DAYS)
    const mine = rotate(closes, rule)
    const all = rotate(closes, { ...rule, slots: STOCKS })
    return { mine, all, a: curveStats(mine.equity), b: curveStats(all.equity) }
  }, [seed, rule])
  const beat = many ? many.filter((m) => m.mine.cagr > m.all.cagr).length : 0
  const sorted = many ? many.map((m) => m.mine.cagr - m.all.cagr).sort((a, b) => a - b) : []

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card p-4">
        <p className="text-sm text-muted">Thirty <b className="text-ink">made-up stocks</b> follow random paths. The rule ranks them by their recent return, holds the top ones in equal slots and rebalances on a schedule, paying costs on each trade. Compare it with simply holding all thirty.</p>
        <div className="mt-4 space-y-2">
          <Pick label="Slots held" value={rule.slots} options={SLOTS.map((v) => ({ v, l: String(v) }))} onChange={(slots) => set({ slots })} />
          <Pick label="Ranked on" value={rule.lookback} options={LOOKBACKS} onChange={(lookback) => set({ lookback })} />
          <Pick label="Rebalance" value={rule.every} options={EVERY} onChange={(every) => set({ every })} />
          <Pick label="Cost per trade" value={rule.costBps} options={COSTS.map((v) => ({ v, l: `${v / 100}%` }))} onChange={(costBps) => set({ costBps })} />
        </div>
        <div className="mt-4">
          <LineChart log ariaLabel="Value of the rotation compared with holding all thirty stocks" series={[
            { label: `Top ${rule.slots} rotation`, values: one.mine.equity, className: 'stroke-accent' },
            { label: 'Hold all 30, equal weights', values: one.all.equity, className: 'stroke-muted', dashed: true },
          ]} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-muted">Yearly growth</dt><dd className="num text-xl font-bold">{pct(one.a.cagr)}</dd><dd className="num text-xs text-muted">all 30: {pct(one.b.cagr)}</dd></div>
          <div><dt className="text-xs text-muted">Worst fall</dt><dd className="num text-xl font-bold">{pct(one.a.maxDrawdown)}</dd><dd className="num text-xs text-muted">all 30: {pct(one.b.maxDrawdown)}</dd></div>
          <div><dt className="text-xs text-muted">Sharpe, 0% rate</dt><dd className="num text-xl font-bold">{one.a.sharpe.toFixed(2)}</dd><dd className="num text-xs text-muted">all 30: {one.b.sharpe.toFixed(2)}</dd></div>
          <div><dt className="text-xs text-muted">Traded per year</dt><dd className="num text-xl font-bold">{(one.mine.turnover / (DAYS / 252)).toFixed(1)}×</dd><dd className="num text-xs text-muted">{one.mine.rebalances} rebalances</dd></div>
        </dl>
        <button onClick={() => { setSeed(newSeed()); setMany(null) }} className="mt-4 rounded-md main-action px-4 py-2 text-sm font-bold">New random market</button>
      </section>

      <aside className="space-y-4">
        <div className="card p-4">
          <h2 className="text-sm font-semibold">Same rule, 30 random markets</h2>
          {many ? (
            <>
              <p className="mt-2 text-sm">Beat holding everything in <b className="num">{beat} of {many.length}</b>.</p>
              <p className="num mt-1 text-xs text-muted">Yearly growth minus holding all: worst {pct(sorted[0])}, middle {pct(sorted[Math.floor(sorted.length / 2)])}, best {pct(sorted[sorted.length - 1])}</p>
            </>
          ) : <p className="mt-2 text-sm text-muted">One market can make any rule look clever. See how wide the results are.</p>}
          <button onClick={() => setMany(spread(seed, 30, rule))} className="mt-3 rounded-md border border-line px-4 py-2 text-sm font-semibold hover:bg-sunk">{many ? 'Run again' : 'Run 30 markets'}</button>
        </div>
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">The lesson</h2>
          <p className="mt-2 text-muted">These prices have no memory, so ranking on past returns cannot help on average. Fewer slots make results swing more widely in both directions, and frequent rebalancing turns small costs into a steady drag. Before trusting a rotation on real data, test it on periods it was not built on and count what it trades.</p>
        </div>
      </aside>
    </div>
  )
}
