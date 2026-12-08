import { ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ExplodedTicket } from '../components/landing/ExplodedTicket'
import { FilmTravel } from '../components/landing/FilmTravel'
import { GetMonify } from '../components/landing/GetMonify'
import { LandingFilm } from '../components/landing/LandingFilm'
import { LandingHero } from '../components/landing/LandingHero'
import { LandingJourney } from '../components/landing/LandingJourney'
import { LandingStory } from '../components/landing/LandingStory'
import { PracticePreview } from '../components/landing/PracticePreview'
import { useFits, useMedia } from '../components/landing/useFits'
import { useLenis } from '../components/landing/useLenis'
import { Brand } from '../components/Brand'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { pct, tone } from '../lib/money'
import { usePoll } from '../lib/usePoll'

const STEPS = [
  { title: 'Open a practice account', body: 'Use your virtual balances to practise in India and the US.' },
  { title: 'Pick a stock', body: 'Search by name or ticker. Read the chart and check the quote timestamp.' },
  { title: 'Review your order', body: 'Try a market or limit order. Check the fill, estimated charges and P&L.' },
]

const FAQ = [
  ['What happens to my virtual money?', 'Your demo cash changes when a paper order fills. You can review holdings and orders, or reset your account from the account menu.'],
  ['Where do market prices come from?', 'KellyOS can use Angel One SmartAPI for supported Indian equity quotes when configured. It uses Yahoo Finance for public quotes and historical charts. Prices can be delayed.'],
  ['What happens if the market is closed?', 'Paper orders are queued until the market opens. A limit order still has to meet your limit price before it can fill.'],
  ['How do I use a Python script?', 'Download historical candles from the Python backtest screen, run your script locally, and import the signals it produced. KellyOS replays them against the downloaded candles.'],
]

/** Looping lines like those on the opening sheet. They are made from math and do not copy any real note. */
const ROSETTE = Array.from({ length: 12 }, (_, ring) => {
  const turn = (ring / 12) * Math.PI * 2
  const points = Array.from({ length: 181 }, (_, i) => {
    const a = (i / 180) * Math.PI * 2
    const r = 150 * (1 + 0.17 * Math.sin(a * 10 + turn) + 0.1 * Math.sin(a * 4 - turn * 2))
    return `${(200 + Math.cos(a) * r).toFixed(1)} ${(200 + Math.sin(a) * r).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
})

/** Can this browser draw the 3D journey with its graphics chip? Slow software drawing does not count. */
function canDraw3D() {
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return gl !== null
}

function savesData() {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
}

export function Landing() {
  const still = useMedia('(prefers-reduced-motion: reduce)')
  const roomy = useFits(30, 32)
  const [draws3D, setDraws3D] = useState(canDraw3D)
  const [light] = useState(savesData)
  const travels = draws3D && roomy && !still
  useLenis(!still)
  const { user } = useAuth()
  const { data, error } = usePoll(() => api.indices(), 60_000)
  const cta = user ? { to: '/app', label: 'Open dashboard' } : { to: '/signup', label: 'Open a demo account' }
  const available = (data?.indices ?? []).filter((item) => item.quote)

  return (
    <main id="main-content" tabIndex={-1} className="monify-landing">
      {travels ? <LandingJourney cta={cta} onFail={() => setDraws3D(false)} /> : <LandingHero cta={cta} />}

      {/* In the standard version, everything below rises over the fixed opening. */}
      <div className="landing-rest">
      <section className="landing-tape" aria-label="Market snapshot">
        <div className="landing-wrap landing-tape-layout">
          <b className="shrink-0 text-sm">Market snapshot</b>
          {available.map((i) => i.quote && <Link to={`/app/stock/${encodeURIComponent(i.symbol)}`} key={i.symbol} className="landing-tape-quote">
            <b>{i.label}</b>
            <span className="num">{i.quote.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
            <span className={`num font-semibold ${tone(i.quote.changePct)}`}>{pct(i.quote.changePct)}</span>
          </Link>)}
          {!available.length && <span className="shrink-0 text-xs text-muted">{data || error ? 'Index quotes unavailable' : 'Loading index quotes…'}</span>}
        </div>
      </section>

      {travels && !light ? <FilmTravel /> : <LandingFilm />}

      {!travels && <LandingStory />}

      <div className="landing-wrap">
        <Link to="/app/ipo" className="my-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent hover:underline">Explore IPO scenarios <ArrowUpRight size={16} aria-hidden /></Link>

        <section id="how" className="landing-section landing-split" aria-labelledby="landing-first-trade">
          <div>
            <h2 id="landing-first-trade" className="landing-heading">Your first paper trade.</h2>
            <p className="mt-3 text-muted">Your demo account starts with ₹10,00,000 and $10,000 in virtual cash.</p>
            {/* The standard opening already shows this chart. */}
            {travels && <div className="landing-try"><PracticePreview /></div>}
          </div>
          <ol className="landing-steps">
            {STEPS.map(({ title, body }, index) => <li key={title}>
              <span aria-hidden className="num">{index + 1}</span>
              <div><h3>{title}</h3><p>{body}</p></div>
            </li>)}
          </ol>
        </section>

        <ExplodedTicket />

        <GetMonify signedIn={!!user} />

        <section className="landing-section landing-split" aria-labelledby="landing-faq">
          <h2 id="landing-faq" className="landing-heading">Common questions.</h2>
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map(([question, answer]) => <details key={question} className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-semibold marker:hidden">{question}<ChevronDown size={18} className="shrink-0 text-muted group-open:rotate-180" aria-hidden /></summary>
              <p className="max-w-2xl pb-4 text-sm leading-relaxed text-muted">{answer}</p>
            </details>)}
          </div>
        </section>

        <section className="landing-close" aria-labelledby="landing-close-title">
          <svg viewBox="0 0 400 400" aria-hidden>{ROSETTE.map((ring) => <path key={ring} d={ring} />)}</svg>
          <h2 id="landing-close-title" className="landing-heading">Try it on paper first.</h2>
          <Link to={cta.to} className="landing-primary">{cta.label} <ArrowUpRight size={18} aria-hidden /></Link>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 py-8">
          <div className="flex items-center gap-2"><Brand /></div>
          <p className="max-w-lg text-xs text-muted">All trades use virtual money. Market data may be delayed. <a href="https://logo.dev" target="_blank" rel="noopener" className="underline hover:text-ink">Some logos provided by Logo.dev</a></p>
          <Link to={cta.to} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent hover:underline">{cta.label} <ArrowRight size={16} aria-hidden /></Link>
        </footer>
      </div>
      </div>
    </main>
  )
}
