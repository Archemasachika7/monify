import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, ArrowUpRight, Code2, Dumbbell, FlaskConical, Plus, Rocket, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, type Fund, type Holding, type IndexItem, type WatchItem } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { exch, fmt, fmtSigned, pct, ticker, tone } from '../../lib/money'
import { DUR, EASE, rise, stagger } from '../../lib/motion'
import { usePoll } from '../../lib/usePoll'
import { SymbolSearch } from '../../components/app/SymbolSearch'
import { AreaChart } from '../../components/app/AreaChart'
import { LiveSpark, SymbolAvatar, symbolHash, tileColor, useIsDark } from '../../components/app/Spark'
import { toast } from '../../components/app/Toast'

type Cur = 'INR' | 'USD'
const BENCH: Record<Cur, { symbol: string; label: string; tz: string }> = {
  INR: { symbol: '^NSEI', label: 'NIFTY 50', tz: 'Asia/Kolkata' },
  USD: { symbol: '^GSPC', label: 'S&P 500', tz: 'America/New_York' },
}
const RANGES = ['1D', '1W', '1M', '1Y'] as const
type Range = (typeof RANGES)[number]

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
const focusSearch = () => document.getElementById('market-search')?.focus()

export function Home() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const welcome = params.get('welcome') === '1'
  const pf = usePoll(() => api.portfolio(), 20_000)
  const wl = usePoll(() => api.watchlist(), 10_000)
  const ix = usePoll(() => api.indices(), 30_000)
  const [cur, setCur] = useState<Cur>('INR')
  const reloadPf = pf.reload, reloadWl = wl.reload

  useEffect(() => {
    const r = () => { reloadPf(); reloadWl() }
    window.addEventListener('portfolio-changed', r)
    return () => window.removeEventListener('portfolio-changed', r)
  }, [reloadPf, reloadWl])

  const first = user?.name?.split(' ')[0]
  const nse = ix.data?.indices.find((i) => i.symbol === '^NSEI')?.quote
  const us = ix.data?.indices.find((i) => i.symbol === '^GSPC')?.quote
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <motion.div variants={stagger(7, 0.05)} initial="hidden" animate="show" className="space-y-5 sm:space-y-6">
      <motion.header variants={rise} className="flex flex-wrap items-end justify-between gap-4 pt-1">
        <div>
          <p className="text-sm text-muted">{today}</p>
          <h1 className="font-display mt-1 text-3xl font-semibold sm:text-[2.6rem]">{greeting()}{first ? `, ${first}` : ''}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MarketChip label="NSE" open={nse?.marketOpen} />
          <MarketChip label="NYSE" open={us?.marketOpen} />
        </div>
      </motion.header>

      {welcome && (
        <motion.div variants={rise} className="card flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
          <p><span className="font-semibold">Your practice account is ready.</span> You have ₹10,00,000 and $10,000 of virtual money. Search a stock to place your first order.</p>
          <button onClick={() => setParams({})} aria-label="Dismiss welcome message" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunk"><X size={16} aria-hidden /></button>
        </motion.div>
      )}

      <motion.div variants={rise}>
        <Hero funds={pf.data?.funds} holdings={pf.data?.holdings ?? []} cur={cur} setCur={setCur} error={pf.error} retry={pf.reload}
          bench={ix.data?.indices.find((i) => i.symbol === BENCH[cur].symbol)} />
      </motion.div>

      <motion.section variants={rise} aria-label="Market indices" className="scroll-thin -mx-3 flex snap-x gap-3 overflow-x-auto px-3 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0 lg:grid-cols-5">
        {ix.data
          ? ix.data.indices.map((i) => <IndexCard key={i.symbol} item={i} />)
          : Array.from({ length: 5 }, (_, i) => <div key={i} className="card h-[104px] min-w-[170px] shrink-0 animate-pulse sm:min-w-0" aria-hidden />)}
      </motion.section>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr] lg:gap-6">
        <motion.section variants={rise} aria-labelledby="heat-h" className="card p-5 sm:p-6">
          <Heatmap items={wl.data?.items} />
        </motion.section>
        <motion.section variants={rise} aria-label="Watchlist movers" className="card p-5 sm:p-6">
          <Movers items={wl.data?.items ?? []} loading={!wl.data} />
        </motion.section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr] lg:gap-6">
        <motion.section variants={rise} className="card min-w-0 overflow-hidden">
          <Watchlist items={wl.data?.items} error={wl.error} reload={wl.reload} />
        </motion.section>
        <motion.section variants={rise} className="card min-w-0 overflow-hidden">
          <HoldingsPanel holdings={pf.data?.holdings} fund={pf.data?.funds.find((f) => f.currency === cur)} cur={cur} />
        </motion.section>
      </div>

      <motion.section variants={rise} aria-labelledby="tools-h">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="tools-h" className="text-base font-semibold">Build and practise</h2>
          <span className="text-xs text-muted">Everything runs on virtual money</span>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tool i={0} to="/app/scripts" icon={Code2} title="Strategy scripts" body="Write a JavaScript rule, backtest a year, then run it live." />
          <Tool i={1} to="/app/scripts/python" icon={FlaskConical} title="Python lab" body="Pandas-style backtests that run in your browser." />
          <Tool i={2} to="/app/ipo" icon={Rocket} title="IPO estimator" body="Listing-gain estimate from GMP and subscription." />
          <Tool i={3} to="/app/gym" icon={Dumbbell} title="Quant gym" body="Drills on sizing, calibration and market making." />
        </div>
      </motion.section>
    </motion.div>
  )
}

/* ── hero ─────────────────────────────────────────────────────────────── */

function DotField() {
  // Flat dot texture (an SVG pattern, not a gradient), faded toward the left by opacity only.
  return (
    <svg className="pointer-events-none absolute inset-y-0 right-0 h-full w-2/3 opacity-[0.35]" aria-hidden>
      <defs>
        <pattern id="hero-dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#8eabff" opacity="0.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hero-dots)" />
    </svg>
  )
}

function DarkTabs<K extends string>({ value, onChange, options, id, label }: {
  value: K; onChange: (k: K) => void; options: readonly (readonly [K, string])[]; id: string; label: string
}) {
  return (
    <div className="flex shrink-0 rounded-lg bg-white/[0.07] p-0.5 text-xs font-semibold" role="tablist" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`relative min-h-8 rounded-md px-3 ${value === k ? 'text-market-night' : 'text-market-mist hover:text-white'}`}>
          {value === k && <motion.span layoutId={id} className="absolute inset-0 rounded-md bg-white" transition={{ duration: DUR.standard, ease: EASE }} />}
          <span className="relative">{l}</span>
        </button>
      ))}
    </div>
  )
}

function Hero({ funds, holdings, cur, setCur, error, retry, bench }: {
  funds?: Fund[]; holdings: Holding[]; cur: Cur; setCur: (c: Cur) => void; error: string | null; retry: () => void; bench?: IndexItem
}) {
  const f = funds?.find((x) => x.currency === cur)
  const positions = holdings.filter((h) => h.currency === cur).length
  const overallPct = f && f.startCash ? (f.totalPnl / f.startCash) * 100 : 0
  const investedShare = f && f.netWorth > 0 ? Math.min(100, (f.current / f.netWorth) * 100) : 0

  const [range, setRange] = useState<Range>('1D')
  const b = BENCH[cur]
  const ch = usePoll(() => api.chart(b.symbol, range), range === '1D' ? 60_000 : 600_000, [b.symbol, range])
  const points = ch.data ? ch.data.bars.filter((x) => Number.isFinite(x.close)).map((x) => ({ time: x.time, close: x.close })) : (ch.error ? [] : null)
  const rangeChg = range === '1D' && bench?.quote
    ? bench.quote.changePct
    : points && points.length > 1 ? ((points[points.length - 1].close - points[0].close) / points[0].close) * 100 : 0
  const tfmt = (t: number) => new Intl.DateTimeFormat('en-IN', range === '1D'
    ? { hour: 'numeric', minute: '2-digit', timeZone: b.tz }
    : { day: 'numeric', month: 'short', year: range === '1Y' ? '2-digit' : undefined, timeZone: b.tz }).format(t * 1000)
  const pfmt = (v: number) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 })
  const pill = (v: number) => v > 0 ? 'bg-[#3ddc97]/15 text-[#5fe6aa]' : v < 0 ? 'bg-[#ff8a8a]/15 text-[#ff9d9d]' : 'bg-white/10 text-market-mist'

  return (
    <section aria-label="Portfolio" className="relative overflow-hidden rounded-[22px] bg-market-night text-white">
      <DotField />
      <div className="relative grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex flex-col p-6 sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-market-mist">Account value</p>
            <DarkTabs id="hero-cur" label="Market" value={cur} onChange={setCur} options={[['INR', 'India ₹'], ['USD', 'US $']] as const} />
          </div>

          {!f ? (
            <div className="py-8 text-sm text-market-mist" role="status">
              {error ? <>Balances unavailable. <button onClick={retry} className="font-semibold text-white underline">Retry</button></> : <span className="block h-14 w-72 max-w-full animate-pulse rounded-xl bg-white/10" />}
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={cur} className="flex flex-1 flex-col"
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: DUR.standard, ease: EASE } }} exit={{ opacity: 0, transition: { duration: DUR.quick } }}>
                <p className="num font-display mt-3 text-[clamp(2.4rem,5.5vw,3.6rem)] font-semibold leading-none">{fmt(f.netWorth, cur)}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                  <span className={`num rounded-full px-2.5 py-1 font-semibold ${pill(f.totalPnl)}`}>{fmtSigned(f.totalPnl, cur)} · {pct(overallPct)}</span>
                  <span className="text-market-mist">all time</span>
                  <span className={`num ml-2 rounded-full px-2.5 py-1 font-semibold ${pill(f.dayChange)}`}>{fmtSigned(f.dayChange, cur)}</span>
                  <span className="text-market-mist">today</span>
                </div>

                <div className="mt-auto pt-8">
                  <div className="flex justify-between text-xs text-market-mist">
                    <span>Invested <span className="num font-semibold text-white">{investedShare.toFixed(0)}%</span></span>
                    <span>Cash <span className="num font-semibold text-white">{(100 - investedShare).toFixed(0)}%</span></span>
                  </div>
                  <div className="mt-2 flex h-2 gap-1" role="img" aria-label={`${investedShare.toFixed(0)} percent invested`}>
                    <motion.span className="h-full rounded-full bg-[#8eabff]" initial={{ width: 0 }} animate={{ width: `${investedShare}%` }} transition={{ duration: DUR.slow, ease: EASE }} />
                    <span className="h-full flex-1 rounded-full bg-white/10" />
                  </div>
                  <dl className="mt-5 grid grid-cols-3 divide-x divide-white/10 rounded-2xl bg-white/[0.05]">
                    <HeroStat label="Cash" value={fmt(f.cash, cur, 0)} />
                    <HeroStat label="Invested" value={fmt(f.invested, cur, 0)} />
                    <HeroStat label={positions === 1 ? '1 position' : `${positions} positions`} value={fmt(f.current, cur, 0)} />
                  </dl>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        <div className="border-t border-white/10 p-6 sm:p-8 lg:border-t-0 lg:border-l">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-wide text-market-mist">Benchmark · {b.label}</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="num text-2xl font-bold">{bench?.quote ? pfmt(bench.quote.price) : '—'}</span>
                <span className={`num text-sm font-semibold ${rangeChg >= 0 ? 'text-[#5fe6aa]' : 'text-[#ff9d9d]'}`}>{pct(rangeChg)} <span className="font-normal text-market-mist">{range === '1D' ? 'today' : range}</span></span>
              </p>
            </div>
            <DarkTabs id="hero-range" label="Chart range" value={range} onChange={setRange} options={RANGES.map((r) => [r, r] as const)} />
          </div>
          <div className="mt-6">
            <AreaChart points={points} up={rangeChg >= 0} tone="dark" height={210} label={b.label} format={pfmt} timeFormat={tfmt} />
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-market-mist">
            <span>{points && points.length > 1 ? tfmt(points[0].time) : ''}</span>
            <Link to={`/app/stock/${encodeURIComponent(b.symbol)}`} className="inline-flex min-h-8 items-center gap-1 font-semibold text-white hover:underline">
              Open full chart <ArrowUpRight size={13} aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 px-3 py-3 sm:px-4">
      <dt className="truncate text-[11px] text-market-mist">{label}</dt>
      <dd className="num mt-0.5 truncate text-sm font-bold sm:text-base">{value}</dd>
    </div>
  )
}

/* ── market strip ─────────────────────────────────────────────────────── */

function MarketChip({ label, open }: { label: string; open: boolean | undefined }) {
  if (open === undefined) return <span className="inline-flex h-8 w-28 animate-pulse rounded-full bg-sunk" aria-hidden />
  return (
    <span className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${open ? 'border-accent/30 bg-accent-soft text-accent' : 'border-line bg-panel text-muted'}`}>
      {label} <span className="font-normal">{open ? 'trading now' : 'closed'}</span>
    </span>
  )
}

function IndexCard({ item }: { item: IndexItem }) {
  const q = item.quote
  return (
    <Link to={`/app/stock/${encodeURIComponent(item.symbol)}`}
      className="card group min-w-[170px] shrink-0 snap-start p-4 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-muted sm:min-w-0">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-muted">{item.label}</p>
        <ArrowUpRight size={14} className="text-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </div>
      {q ? (
        <div className="mt-2 flex items-end justify-between gap-2">
          <div>
            <p className="num text-lg font-bold tracking-tight">{q.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            <p className={`num text-xs font-semibold ${tone(q.changePct)}`}>{pct(q.changePct)}</p>
          </div>
          <LiveSpark symbol={item.symbol} up={q.changePct >= 0} width={64} height={30} />
        </div>
      ) : <p className="mt-3 text-sm text-muted">Unavailable</p>}
    </Link>
  )
}

/* ── heatmap + movers ─────────────────────────────────────────────────── */

function Tabs<K extends string>({ value, onChange, options, id, label }: {
  value: K; onChange: (k: K) => void; options: readonly (readonly [K, string])[]; id: string; label: string
}) {
  return (
    <div className="flex shrink-0 rounded-lg bg-sunk p-0.5 text-xs font-semibold" role="tablist" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`relative min-h-8 rounded-md px-3 ${value === k ? 'text-ink' : 'text-muted hover:text-ink'}`}>
          {value === k && <motion.span layoutId={id} className="absolute inset-0 rounded-md border border-line bg-panel" transition={{ duration: DUR.standard, ease: EASE }} />}
          <span className="relative">{l}</span>
        </button>
      ))}
    </div>
  )
}

function Heatmap({ items }: { items?: WatchItem[] }) {
  const tiles = (items ?? []).filter((i) => i.quote).sort((a, b) => b.quote!.changePct - a.quote!.changePct)
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="heat-h" className="text-base font-semibold">Watchlist heatmap</h2>
        <span className="text-xs text-muted">Colour strength = size of today's move</span>
      </div>
      {!items ? (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-[84px] animate-pulse rounded-xl bg-sunk" />)}</div>
      ) : tiles.length ? (
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {tiles.map((w, i) => {
            const c = w.quote!.changePct
            const strength = Math.round(14 + Math.min(1, Math.abs(c) / 4) * 72)
            const strong = strength > 48
            return (
              <motion.li key={w.symbol} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1, transition: { delay: i * 0.03, duration: DUR.standard, ease: EASE } }}>
                <Link to={`/app/stock/${encodeURIComponent(w.symbol)}`}
                  className={`flex h-[84px] flex-col justify-between rounded-xl p-3 transition-transform duration-200 hover:-translate-y-0.5 ${strong ? 'text-white' : 'text-ink'}`}
                  style={{ background: `color-mix(in srgb, var(${c >= 0 ? '--up' : '--down'}) ${strength}%, var(--panel))` }}>
                  <span className="truncate text-sm font-bold">{ticker(w.symbol)}</span>
                  <span>
                    <span className="num block text-base font-bold leading-tight">{pct(c)}</span>
                    <span className={`num block truncate text-[11px] ${strong ? 'text-white/80' : 'text-muted'}`}>{fmt(w.quote!.price, w.quote!.currency)}</span>
                  </span>
                </Link>
              </motion.li>
            )
          })}
        </ul>
      ) : (
        <p className="mt-4 rounded-xl bg-sunk px-4 py-10 text-center text-sm text-muted">Add stocks to your watchlist to see the heatmap.</p>
      )}
    </>
  )
}

function Movers({ items, loading }: { items: WatchItem[]; loading: boolean }) {
  const [side, setSide] = useState<'up' | 'down'>('up')
  const list = useMemo(() => {
    const sorted = items.filter((i) => i.quote).sort((a, b) => b.quote!.changePct - a.quote!.changePct)
    return side === 'up'
      ? sorted.filter((i) => i.quote!.changePct >= 0).slice(0, 5)
      : sorted.reverse().filter((i) => i.quote!.changePct < 0).slice(0, 5)
  }, [items, side])
  const max = Math.max(0.01, ...list.map((i) => Math.abs(i.quote!.changePct)))

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Top movers</h2>
        <Tabs id="movers-tab" label="Movers" value={side} onChange={setSide} options={[['up', 'Gainers'], ['down', 'Losers']] as const} />
      </div>
      <ul className="mt-4 space-y-1">
        {loading && Array.from({ length: 5 }, (_, i) => <li key={i} className="my-2 h-10 animate-pulse rounded-lg bg-sunk" aria-hidden />)}
        {list.map((w, i) => {
          const c = w.quote!.changePct
          return (
            <li key={w.symbol}>
              <Link to={`/app/stock/${encodeURIComponent(w.symbol)}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-sunk">
                <span className="num w-4 text-xs font-semibold text-muted">{i + 1}</span>
                <SymbolAvatar symbol={w.symbol} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{ticker(w.symbol)}</span>
                    <span className={`num text-sm font-semibold ${tone(c)}`}>{pct(c)}</span>
                  </span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunk">
                    <motion.span key={side} className={`block h-full rounded-full ${c >= 0 ? 'bg-up' : 'bg-down'}`}
                      initial={{ width: 0 }} animate={{ width: `${(Math.abs(c) / max) * 100}%` }} transition={{ duration: DUR.slow, ease: EASE, delay: i * 0.04 }} />
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
        {!loading && !list.length && (
          <li className="rounded-xl bg-sunk px-4 py-8 text-center text-sm text-muted">
            {items.length ? `No ${side === 'up' ? 'gainers' : 'losers'} in your watchlist today.` : 'Add stocks to your watchlist to see movers.'}
          </li>
        )}
      </ul>
    </>
  )
}

/* ── watchlist + holdings ─────────────────────────────────────────────── */

function Watchlist({ items, error, reload }: { items?: WatchItem[]; error: string | null; reload: () => void }) {
  const [adding, setAdding] = useState(false)
  const remove = async (s: string) => {
    try { await api.unwatch(s); reload() } catch (e) { toast.err((e as Error).message) }
  }
  return (
    <>
      <header className="flex items-center justify-between px-5 pt-5 pb-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">Watchlist</h2>
          {items && <span className="num rounded-full bg-sunk px-2 py-0.5 text-xs font-semibold text-muted">{items.length}</span>}
        </div>
        <button onClick={() => setAdding((a) => !a)} aria-expanded={adding}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-accent hover:bg-accent-soft">
          {adding ? <X size={15} aria-hidden /> : <Plus size={15} aria-hidden />} {adding ? 'Close' : 'Add stock'}
        </button>
      </header>
      <AnimatePresence>
        {adding && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: DUR.standard, ease: EASE } }} exit={{ height: 0, opacity: 0 }}>
            <div className="px-5 pb-3">
              <SymbolSearch autoFocus placeholder="Add to watchlist..." onPick={async (r) => {
                try { await api.watch(r.symbol); toast.ok(`${ticker(r.symbol)} added to watchlist.`); reload() } catch (e) { toast.err((e as Error).message) }
              }} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ul className="px-2 pb-2">
        {(items ?? []).map((w) => (
          <li key={w.symbol} className="group flex items-center rounded-xl hover:bg-sunk">
            <Link to={`/app/stock/${encodeURIComponent(w.symbol)}`} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
              <SymbolAvatar symbol={w.symbol} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{ticker(w.symbol)}</span>
                <span className="block truncate text-xs text-muted">{exch(w.symbol, w.quote?.exchange)} · {w.name}</span>
              </span>
              <LiveSpark symbol={w.symbol} up={w.quote ? w.quote.changePct >= 0 : undefined} width={84} height={28} className="hidden sm:block" />
              <span className="shrink-0 text-right whitespace-nowrap sm:min-w-36">
                <span className="num block text-sm font-semibold">{w.quote ? fmt(w.quote.price, w.quote.currency) : '—'}</span>
                {w.quote && <span className={`num block text-xs font-medium ${tone(w.quote.changePct)}`}>{fmtSigned(w.quote.change, w.quote.currency)} ({pct(w.quote.changePct)})</span>}
              </span>
            </Link>
            <button onClick={() => remove(w.symbol)} aria-label={`Remove ${ticker(w.symbol)}`}
              className="mr-1 grid size-9 shrink-0 place-items-center rounded-lg text-muted opacity-40 hover:bg-panel hover:text-ink group-hover:opacity-100 focus-visible:opacity-100">
              <Trash2 size={14} aria-hidden />
            </button>
          </li>
        ))}
        {items && !items.length && <li className="mx-3 mb-3 rounded-xl bg-sunk px-4 py-8 text-center text-sm text-muted">Add a stock to track its price here.</li>}
        {!items && (error
          ? <li className="px-3 py-6 text-sm text-muted">Watchlist unavailable. <button onClick={reload} className="font-semibold text-accent underline">Retry</button></li>
          : Array.from({ length: 4 }, (_, i) => <li key={i} className="mx-3 my-2 h-11 animate-pulse rounded-lg bg-sunk" aria-hidden />))}
      </ul>
    </>
  )
}

function Donut({ parts, size = 132 }: { parts: { key: string; value: number; color: string }[]; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  const r = size / 2 - 10, c = 2 * Math.PI * r
  let acc = 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunk)" strokeWidth={14} />
      {parts.map((p) => {
        const len = (p.value / total) * c
        const gap = parts.length > 1 ? Math.min(3, len / 3) : 0
        const el = (
          <motion.circle key={p.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={14}
            strokeDashoffset={-acc} initial={{ strokeDasharray: `0 ${c}` }} animate={{ strokeDasharray: `${Math.max(0, len - gap)} ${c}` }}
            transition={{ duration: DUR.slow, ease: EASE }} />
        )
        acc += len
        return el
      })}
    </svg>
  )
}

function HoldingsPanel({ holdings, fund, cur }: { holdings?: Holding[]; fund?: Fund; cur: Cur }) {
  const dark = useIsDark()
  const all = (holdings ?? []).slice().sort((a, b) => b.current - a.current)
  const mine = all.filter((h) => h.currency === cur)
  const parts = [
    ...mine.map((h) => ({ key: h.symbol, label: ticker(h.symbol), value: h.current, color: tileColor(symbolHash(h.symbol), dark)[1] })),
    ...(fund && fund.cash > 0 ? [{ key: '__cash', label: 'Cash', value: fund.cash, color: 'var(--line)' }] : []),
  ]
  const total = parts.reduce((s, p) => s + p.value, 0) || 1

  return (
    <>
      <header className="flex items-center justify-between px-5 pt-5 pb-2">
        <h2 className="text-base font-semibold">Holdings</h2>
        <Link to="/app/holdings" className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-accent hover:bg-accent-soft">
          See all <ArrowRight size={14} aria-hidden />
        </Link>
      </header>
      {mine.length > 0 && (
        <div className="mx-5 mb-2 flex items-center gap-5 rounded-2xl bg-sunk p-4">
          <div className="relative shrink-0">
            <Donut parts={parts} />
            <span className="absolute inset-0 grid place-items-center text-center">
              <span><span className="block text-[11px] text-muted">Invested</span>
                <span className="num block text-sm font-bold">{fund && fund.netWorth ? Math.round((fund.current / fund.netWorth) * 100) : 0}%</span></span>
            </span>
          </div>
          <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
            {parts.slice(0, 5).map((p) => (
              <li key={p.key} className="flex items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
                <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>
                <span className="num text-muted">{((p.value / total) * 100).toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {all.length > 0 ? (
        <ul className="px-2 pb-2">
          {all.slice(0, 5).map((h) => (
            <li key={h.symbol}>
              <Link to={`/app/stock/${encodeURIComponent(h.symbol)}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-sunk">
                <SymbolAvatar symbol={h.symbol} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{ticker(h.symbol)}</span>
                  <span className="num block text-xs text-muted">{h.qty} × {fmt(h.avg_price, h.currency)}</span>
                </span>
                <span className="text-right">
                  <span className="num block text-sm font-semibold">{fmt(h.current, h.currency, 0)}</span>
                  <span className={`num block text-xs font-medium ${tone(h.pnl)}`}>{fmtSigned(h.pnl, h.currency, 0)} ({pct(h.pnlPct)})</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : holdings ? (
        <div className="mx-5 mb-5 rounded-2xl bg-sunk px-5 py-9 text-center">
          <EmptyBars />
          <p className="mt-4 text-sm font-semibold">No positions yet</p>
          <p className="mx-auto mt-1 max-w-64 text-xs text-muted">Buy any stock with virtual money. It shows up here once the order fills.</p>
          <button onClick={focusSearch} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90">
            <Search size={15} aria-hidden /> Find a stock
          </button>
        </div>
      ) : <div className="mx-5 mb-5 h-40 animate-pulse rounded-xl bg-sunk" aria-hidden />}
    </>
  )
}

function EmptyBars() {
  const bars = [14, 22, 18, 30, 26, 38, 34]
  return (
    <svg width="96" height="48" viewBox="0 0 96 48" aria-hidden className="mx-auto text-accent">
      {bars.map((h, i) => (
        <motion.rect key={i} x={i * 13 + 2} width="9" rx="2" fill="currentColor" opacity={0.2 + i * 0.1}
          initial={{ height: 0, y: 48 }} animate={{ height: h, y: 48 - h }} transition={{ duration: DUR.slow, ease: EASE, delay: 0.2 + i * 0.05 }} />
      ))}
    </svg>
  )
}

/* ── tools ────────────────────────────────────────────────────────────── */

function Tool({ i, to, icon: Icon, title, body }: { i: number; to: string; icon: typeof Code2; title: string; body: string }) {
  const dark = useIsDark()
  const [bg, fg] = tileColor(i, dark)
  return (
    <Link to={to} className="card group relative flex flex-col overflow-hidden p-4 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-muted sm:p-5">
      <span className="grid size-11 place-items-center rounded-xl" style={{ background: bg, color: fg }}><Icon size={20} aria-hidden /></span>
      <span className="mt-4 flex items-center gap-1 text-sm font-semibold">{title}
        <ArrowRight size={14} className="-translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
      </span>
      <span className="mt-1 text-xs leading-relaxed text-muted">{body}</span>
    </Link>
  )
}
