import type { IndexItem } from '../../lib/api'
import { pct, tone } from '../../lib/money'

export const ITEMS = [
  { topic: 'Markets', title: 'Follow the markets', body: 'Track NSE, BSE and US stocks on a watchlist. Practise market, limit and after-market orders, then review your fills and positions.' },
  { topic: 'Backtests', title: 'Backtest a strategy', body: 'Write JavaScript in KellyOS or import signals from a Python notebook. Replay your rules on historical candles and review the simulated fills.' },
  { topic: 'Quant Gym', title: 'Train quantitative skills', body: 'Quote markets, solve expected-value puzzles, and see how strategies perform on new data. Read source-linked research on trading firms.' },
  { topic: 'IPOs', title: 'Explore IPO scenarios', body: 'Enter subscription figures to see how institutional, retail and other inputs affect the estimated listing range.' },
] as const

export function FeatureStage({ indices }: { indices: IndexItem[] }) {
  return (
    <section id="features" className="scroll-mt-20 border-b border-line bg-panel">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:py-16">
        <h2 className="font-display text-3xl font-semibold sm:text-4xl">What you can practise</h2>
        <div className="mt-5 divide-y divide-line border-y border-line">
          {ITEMS.map(({ title, body }, i) => (
            <article key={title} className="grid min-w-0 items-center gap-4 py-6 sm:grid-cols-2 sm:gap-10">
              <div><h3 className="font-display text-2xl font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p></div>
              <Visual i={i} indices={indices} />
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Visual({ i, indices }: { i: number; indices: IndexItem[] }) {
  const card = 'flex h-full w-full min-w-0 flex-col justify-center rounded-lg border border-line p-4 sm:p-6'
  if (i === 0) return (
    <div className={`${card} bg-panel`}>
      <p className="mb-3 text-sm font-semibold">Market snapshot</p>
      <ul className="divide-y divide-line border-y border-line">
        {(indices.length ? indices.slice(0, 4) : [{ label: 'NIFTY 50', quote: null }, { label: 'S&P 500', quote: null }]).map((x) => (
          <li key={x.label} className="flex flex-wrap items-center justify-between gap-x-2 py-3 text-xs sm:text-sm">
            <b>{x.label}</b>
            {x.quote ? <span className="num">{x.quote.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })} <b className={tone(x.quote.changePct)}>{pct(x.quote.changePct)}</b></span> : <span className="text-muted">Quote unavailable</span>}
          </li>
        ))}
      </ul>
    </div>
  )
  if (i === 1) return (
    <div className={`${card} bg-market-night text-white`}>
      <p className="text-sm font-semibold text-market-mist">Python backtest</p>
      <pre className="mt-3 overflow-x-auto py-2 font-mono text-[12px] leading-relaxed sm:text-sm"><code>{`# signal at today's close
if crossed_above and shares == 0:
    yield time, "BUY", 1`}</code></pre>
      <p className="mt-3 border-t border-white/20 pt-3 text-sm text-market-mist">Replay fills at the next candle's open.</p>
    </div>
  )
  if (i === 2) return (
    <div className={`${card} bg-panel`}>
      <p className="mb-3 text-sm font-semibold">Three hidden dice. What price would you quote?</p>
      <div className="flex gap-2" aria-hidden>
        {[1, 2, 3].map((die) => <span key={die} className="grid size-11 place-items-center rounded-lg border border-line bg-panel font-display text-2xl font-semibold text-accent">?</span>)}
      </div>
      <dl className="mt-4 grid grid-cols-2 divide-x divide-line border-t border-line pt-3 text-sm">
        <div><dt className="text-muted">Example bid</dt><dd className="num text-xl font-bold">9.5</dd></div>
        <div className="pl-4"><dt className="text-muted">Example ask</dt><dd className="num text-xl font-bold">11.5</dd></div>
      </dl>
    </div>
  )
  return (
    <div className={`${card} bg-panel`}>
      <p className="text-sm font-semibold">Example IPO scenario</p>
      <p className="num mt-1 font-display text-4xl font-semibold text-up sm:text-5xl">+29%</p>
      <p className="mt-1 text-sm text-muted">Estimated listing gain. Example only.</p>
      <dl className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Institutional demand</dt><dd className="num font-semibold">50×</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Retail demand</dt><dd className="num font-semibold">10×</dd></div>
      </dl>
    </div>
  )
}
