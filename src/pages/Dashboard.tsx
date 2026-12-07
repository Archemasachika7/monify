import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CandlestickChart, Info, LineChart } from 'lucide-react'
import { isReport, type Report } from '../lib/types'
import { compact, dayChange, exchange, money, signed, slicePane, todayBar, upDown, yearRange } from '../lib/format'
import { DUR, EASE, EASE_EXIT, rise, stagger } from '../lib/motion'
import { Watchlist, type Item } from '../components/Watchlist'
import { VerdictCard, VerdictTag } from '../components/VerdictBadge'
import { CountUp } from '../components/CountUp'
import { PriceChart, type ChartMode } from '../components/PriceChart'
import { RangeBar } from '../components/RangeBar'
import { TradePlan } from '../components/TradePlan'
import { Checks } from '../components/Checks'

const DEMOS = ['NIFTY', 'RELIANCE', 'NVDA']

export function Dashboard() {
  const [items, setItems] = useState<Item[]>([])
  const [active, setActive] = useState<string>('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    Promise.all(DEMOS.map((s) => fetch(`/demo/${s}.json`).then((r) => r.json()).catch(() => null)))
      .then((rs) => {
        const demo = rs.filter(isReport).map((r) => ({ key: `demo-${r.symbol}`, report: r, demo: true }))
        setItems((cur) => [...cur.filter((i) => !i.demo), ...demo])
        setActive((a) => a || demo[0]?.key || '')
      })
  }, [])

  // Files are parsed locally; nothing is uploaded.
  const addFiles = useCallback(async (files: FileList | File[]) => {
    setError('')
    const added: Item[] = []
    for (const f of Array.from(files)) {
      try {
        const r = JSON.parse(await f.text())
        if (!isReport(r)) throw new Error('not a KellyOS report')
        added.push({ key: `file-${r.symbol}-${r.generated}`, report: r, demo: false })
      } catch (e) {
        setError(`${f.name}: ${(e as Error).message}`)
      }
    }
    if (added.length) {
      setItems((cur) => [...added, ...cur.filter((c) => !added.some((a) => a.key === c.key))])
      setActive(added[0].key)
    }
  }, [])

  const current = items.find((i) => i.key === active)

  return (
    <div
      className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]"
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false) }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files) }}
    >
      <div className="min-w-0">
        <Watchlist items={items} active={active} onPick={setActive} onImport={() => input.current?.click()} />
        <input ref={input} type="file" accept="application/json,.json" multiple hidden
          onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
        <AnimatePresence>
          {error && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="mt-2 rounded-md border border-down/40 bg-down-soft px-3 py-2 text-xs text-down" role="alert">{error}</motion.p>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait">
        {current ? <StockView key={active} r={current.report} demo={current.demo} /> : (
          <motion.p key="empty" variants={rise} initial="hidden" animate="show" className="p-6 text-muted">Loading watchlist...</motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {dragging && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: DUR.quick, ease: EASE_EXIT } }}
            className="pointer-events-none fixed inset-3 z-30 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-bg/90">
            <p className="font-medium text-accent">Drop report.json to add it to your watchlist</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

type Range = '1D' | '1M' | '3M' | '6M' | '1Y'
const BARS: Record<Exclude<Range, '1D'>, number> = { '1M': 22, '3M': 66, '6M': 130, '1Y': 252 }

function StockView({ r, demo }: { r: Report; demo: boolean }) {
  const hasIntra = !!r.chart?.intraday
  const [range, setRange] = useState<Range>(r.intent === 'intraday' && hasIntra ? '1D' : '6M')
  const [mode, setMode] = useState<ChartMode>('line')
  const [tab, setTab] = useState<'overview' | 'checks'>('overview')
  const ch = dayChange(r)
  const bar = todayBar(r)
  const yr = yearRange(r)
  const fmt = (v: number) => money(r, v)

  const pane = useMemo(() => {
    if (!r.chart) return null
    if (range === '1D') return r.chart.intraday
    return slicePane(r.chart.daily, BARS[range])
  }, [r, range])
  const rangeChg = pane && pane.bars.length > 1
    ? ((pane.bars[pane.bars.length - 1].close - pane.bars[0].close) / pane.bars[0].close) * 100 : null

  return (
    <motion.div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]" variants={stagger(4, 0.06)} initial="hidden" animate="show"
      exit={{ opacity: 0, y: -6, transition: { duration: DUR.quick, ease: EASE_EXIT } }}>
      <div className="min-w-0 space-y-4">
        {/* Stock header + chart, one card like a broker's stock page */}
        <motion.section variants={rise} className="rounded-lg border border-line bg-panel">
          <header className="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 pt-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight">{r.symbol}</h2>
                <span className="rounded border border-line px-1.5 py-px text-[10px] font-semibold text-muted">{exchange(r)}</span>
                {demo && <span className="rounded bg-accent-soft px-1.5 py-px text-[10px] font-semibold text-accent">DEMO</span>}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
                <span className="text-3xl font-semibold tracking-tight">{r.market === 'IN' ? '₹' : '$'}<CountUp value={r.last_close} /></span>
                <span className={`num text-sm font-semibold ${upDown(ch.abs)}`}>{signed(ch.abs)} ({signed(ch.pct)}%)</span>
                <span className="text-xs text-muted">1D · as of {r.asof}</span>
              </div>
            </div>
            <div className="ml-auto"><VerdictTag verdict={r.verdict} /></div>
          </header>

          <div className="mt-2 px-1">
            {pane ? <PriceChart key={`${range}-${mode}`} pane={pane} intraday={range === '1D'} mode={mode} />
              : <p className="p-10 text-center text-sm text-muted">No chart data in this report.</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2">
            <div className="flex gap-0.5" role="tablist" aria-label="Chart range">
              {(['1D', '1M', '3M', '6M', '1Y'] as const).filter((x) => x !== '1D' || hasIntra).map((x) => (
                <button key={x} role="tab" aria-selected={range === x} onClick={() => setRange(x)}
                  className="relative rounded-md px-3 py-1 text-xs font-semibold text-muted hover:text-ink">
                  {range === x && <motion.span layoutId="range-pill" className="absolute inset-0 rounded-md bg-accent-soft"
                    transition={{ duration: DUR.standard, ease: EASE }} />}
                  <span className={`relative ${range === x ? 'text-accent' : ''}`}>{x}</span>
                </button>
              ))}
            </div>
            {rangeChg !== null && <span className={`num text-xs font-medium ${upDown(rangeChg)}`}>{signed(rangeChg)}% in {range}</span>}
            <div className="ml-auto flex rounded-md border border-line p-0.5">
              {([['line', LineChart, 'Line chart'], ['candle', CandlestickChart, 'Candle chart']] as const).map(([m, Icon, label]) => (
                <button key={m} onClick={() => setMode(m)} aria-label={label} aria-pressed={mode === m}
                  className={`grid size-7 place-items-center rounded ${mode === m ? 'bg-sunk text-ink' : 'text-muted hover:text-ink'}`}>
                  <Icon size={15} />
                </button>
              ))}
            </div>
          </div>
        </motion.section>

        {/* Overview / Checks tabs */}
        <motion.section variants={rise} className="rounded-lg border border-line bg-panel">
          <div className="flex gap-6 border-b border-line px-4" role="tablist">
            {([['overview', 'Overview'], ['checks', `Checks (${r.marks.length})`]] as const).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`relative py-3 text-sm font-semibold ${tab === k ? 'text-accent' : 'text-muted hover:text-ink'}`}>
                {label}
                {tab === k && <motion.span layoutId="tab-line" className="absolute inset-x-0 -bottom-px h-0.5 bg-accent"
                  transition={{ duration: DUR.standard, ease: EASE }} />}
              </button>
            ))}
          </div>
          {tab === 'overview' ? (
            <div className="space-y-5 p-4">
              <h2 className="text-sm font-semibold">Performance</h2>
              {bar && <RangeBar label="Today's" low={bar.low} high={bar.high} value={r.last_close} fmt={fmt} />}
              {yr && <RangeBar label="52W" low={yr.low} high={yr.high} value={r.last_close} fmt={fmt} />}
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-4">
                <Stat label="Open" value={bar ? fmt(bar.open) : '—'} />
                <Stat label="Prev. close" value={fmt(ch.prev)} />
                <Stat label="Volume" value={bar && bar.volume ? compact(r, bar.volume) : '—'} />
                <Stat label="Data" value={r.source} />
              </dl>
            </div>
          ) : (
            <div className="p-3"><Checks marks={r.marks} /></div>
          )}
        </motion.section>
      </div>

      {/* Right rail: verdict + order-window style plan */}
      <motion.div variants={rise} className="space-y-4 xl:sticky xl:top-[7.5rem] xl:self-start">
        <VerdictCard verdict={r.verdict} reasons={r.reasons} />
        <TradePlan r={r} />
        {r.notes.length > 0 && (
          <div className="flex gap-2.5 rounded-lg border border-line bg-panel p-3 text-xs text-muted">
            <Info size={14} className="mt-0.5 shrink-0" />
            <ul className="space-y-1">{r.notes.map((n) => <li key={n}>{n}</li>)}<li>Not investment advice.</li></ul>
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-0.5 font-semibold capitalize">{value}</dd>
    </div>
  )
}
