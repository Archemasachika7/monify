import { ArrowRight, ChevronDown } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { FeatureStage } from '../components/landing/FeatureStage'
import { GetMonify } from '../components/landing/GetMonify'
import { HeroStage } from '../components/landing/HeroStage'
import { JourneyStage } from '../components/landing/JourneyStage'
import { useLenis } from '../components/landing/useLenis'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { pct, tone } from '../lib/money'
import { usePoll } from '../lib/usePoll'

const DESKTOP_TOUR = '(min-width: 900px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)'
const subscribe = (change: () => void) => {
  const media = matchMedia(DESKTOP_TOUR)
  media.addEventListener('change', change)
  return () => media.removeEventListener('change', change)
}

const STEPS = [
  { title: 'Open a practice account', body: 'Use your virtual balances to practise in India and the US.' },
  { title: 'Pick a stock', body: 'Search by name or ticker. Read the chart and check the quote timestamp.' },
  { title: 'Review your order', body: 'Try a market or limit order. Check the fill, estimated charges and P&L.' },
]

const FAQ = [
  ['What happens to my virtual money?', 'Your demo cash changes when a paper order fills. You can review holdings and orders, or reset your account from the account menu.'],
  ['Where do market prices come from?', 'Monify can use Angel One SmartAPI for supported Indian equity quotes when configured. It uses Yahoo Finance for public quotes and historical charts. Prices can be delayed.'],
  ['What happens if the market is closed?', 'Paper orders are queued until the market opens. A limit order still has to meet your limit price before it can fill.'],
  ['How do I use a Python script?', 'Download historical candles from the Python backtest screen, run your script locally, and import the signals it produced. Monify replays them against the downloaded candles.'],
]

export function Landing() {
  const { user } = useAuth()
  const { data, error } = usePoll(() => api.indices(), 60_000)
  const cta = user ? { to: '/app', label: 'Open your dashboard' } : { to: '/signup', label: 'Open a demo account' }
  const journey = useSyncExternalStore(subscribe, () => matchMedia(DESKTOP_TOUR).matches, () => false)
  useLenis(journey)
  const indices = data?.indices ?? []
  const available = indices.filter((item) => item.quote)

  return (
    <main id="main-content" tabIndex={-1}>
      {journey ? <JourneyStage cta={cta} indices={indices} /> : <HeroStage cta={cta} />}

      <section className="border-b border-line bg-panel" aria-label="Market snapshot">
        <div className="scroll-thin mx-auto flex max-w-6xl items-center gap-6 overflow-x-auto px-5 py-3 text-sm">
          <b className="shrink-0 border-r border-line pr-5 text-xs text-muted">Market snapshot</b>
          {available.map((i) => i.quote && <span key={i.symbol} className="flex shrink-0 items-center gap-2">
            <b>{i.label}</b>
            <span className="num">{i.quote.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
            <span className={`num font-semibold ${tone(i.quote.changePct)}`}>{pct(i.quote.changePct)}</span>
          </span>)}
          {!available.length && <span className="shrink-0 text-xs text-muted">{data || error ? 'Index quotes unavailable' : 'Loading index quotes…'}</span>}
        </div>
      </section>

      {!journey && <FeatureStage indices={indices} />}

      <div className="mx-auto max-w-6xl px-5">
        <section id="how" className="grid scroll-mt-20 gap-6 py-14 md:grid-cols-[0.9fr_1.1fr] md:gap-12 sm:py-20">
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">Your first paper trade</h2>
          <ol className="divide-y divide-line border-y border-line">
            {STEPS.map(({ title, body }, index) => <li key={title} className="grid grid-cols-[1.5rem_1fr] gap-3 py-4">
              <span aria-hidden className="num pt-0.5 text-sm text-muted">{index + 1}.</span>
              <div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted">{body}</p></div>
            </li>)}
          </ol>
        </section>

        <div aria-label="Research and practice" className="divide-y divide-line border-y border-line">
          <article id="scripts" className="grid scroll-mt-20 items-center gap-x-12 gap-y-2 py-6 md:grid-cols-[0.9fr_1.1fr]">
            <div><h2 className="font-display text-2xl font-semibold sm:text-3xl">Python backtests</h2>
            <p className="mt-2 max-w-sm text-sm text-muted">Import signals and compare fills, return and drawdown.</p></div>
            <Link to="/app/scripts/python" className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-accent hover:underline">Open Python backtest <ArrowRight size={16} aria-hidden /></Link>
          </article>
          <article id="gym" className="grid scroll-mt-20 items-center gap-x-12 gap-y-2 py-6 md:grid-cols-[0.9fr_1.1fr]">
            <div><h2 className="font-display text-2xl font-semibold sm:text-3xl">Quant Gym</h2>
            <p className="mt-2 max-w-sm text-sm text-muted">Practise market making, probability and position sizing in six drills.</p></div>
            <Link to="/app/gym" className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-accent hover:underline">Open Quant Gym <ArrowRight size={16} aria-hidden /></Link>
          </article>
        </div>

        <GetMonify signedIn={!!user} />

        <section className="grid gap-6 py-14 sm:py-20 md:grid-cols-[0.9fr_1.1fr] md:gap-12">
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">Common questions</h2>
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map(([question, answer]) => <details key={question} className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-semibold marker:hidden">{question}<ChevronDown size={18} className="shrink-0 text-muted group-open:rotate-180" aria-hidden /></summary>
              <p className="max-w-2xl pb-4 text-sm leading-relaxed text-muted">{answer}</p>
            </details>)}
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-line py-6">
          <p className="max-w-lg text-xs text-muted">All trades use virtual money. Market data may be delayed. © {new Date().getFullYear()} Monify.</p>
          <Link to={cta.to} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent hover:underline">{cta.label} <ArrowRight size={16} aria-hidden /></Link>
        </footer>
      </div>
    </main>
  )
}
