import { ArrowDown, ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Bar } from '../../lib/api'
import { fmt } from '../../lib/money'
import { practiceCandles } from '../../lib/practiceSample'

export type HeroProps = { cta: { to: string; label: string } }

export function HeroCopy({ cta }: HeroProps) {
  return (
    <div className="max-w-[34rem]">
      <h1 className="font-display text-[clamp(2.65rem,1.6rem+2.6vw,4.5rem)] font-semibold">A trading desk<br />to practise on.</h1>
      <p className="mt-5 max-w-[38ch] text-base leading-relaxed text-market-mist sm:text-lg">Trade Indian and US stocks with virtual cash, backtest your strategies, and train in Quant Gym.</p>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1">
        <Link to={cta.to} className="inline-flex min-h-12 items-center gap-2 rounded-md bg-white px-4 text-sm font-bold text-market-night hover:bg-market-paper">{cta.label} <ArrowRight size={16} aria-hidden /></Link>
        <a href="#features" className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-white hover:underline">Explore features <ArrowDown size={15} aria-hidden /></a>
      </div>
      <dl aria-label="Starting virtual balances" className="mt-6 flex w-fit gap-6 border-t border-white/20 pt-3 text-sm sm:gap-9">
        <div><dt className="text-market-mist">India</dt><dd className="num mt-1 text-base font-semibold">₹10,00,000</dd></div>
        <div><dt className="text-market-mist">United States</dt><dd className="num mt-1 text-base font-semibold">$10,000</dd></div>
      </dl>
    </div>
  )
}

const monthDay = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function PracticeChart({ bars }: { bars: Bar[] }) {
  const low = Math.min(...bars.map((bar) => bar.low))
  const high = Math.max(...bars.map((bar) => bar.high))
  const range = high - low || 1
  const x = (index: number) => 13 + (index * 394) / (bars.length - 1)
  const y = (price: number) => 142 - ((price - low) / range) * 124
  return (
    <svg aria-hidden="true" viewBox="0 0 420 160" className="block w-full">
      <path d="M0 18h420M0 59h420M0 101h420M0 142h420" fill="none" stroke="currentColor" opacity="0.18" />
      {bars.map((bar, i) => {
        const color = bar.close >= bar.open ? '#b9d1ff' : '#7895d1'
        return <g key={bar.time} stroke={color}>
          <path d={`M${x(i)} ${y(bar.high)}V${y(bar.low)}`} />
          <rect x={x(i) - 3.25} y={Math.min(y(bar.open), y(bar.close))} width="6.5" height={Math.max(1.5, Math.abs(y(bar.open) - y(bar.close)))} fill={bar.close >= bar.open ? color : 'var(--market-panel)'} />
        </g>
      })}
    </svg>
  )
}

export function HeroMarketPreview() {
  const [bars, setBars] = useState<Bar[]>()
  useEffect(() => {
    let active = true
    practiceCandles().then((rows) => {
      if (active) setBars(rows.filter((bar) => [bar.time, bar.open, bar.high, bar.low, bar.close].every(Number.isFinite)).slice(-29))
    }).catch(() => { if (active) setBars([]) })
    return () => { active = false }
  }, [])
  const last = bars?.[bars.length - 1]
  return (
    <figure className="overflow-hidden rounded-xl border border-white/20 bg-market-panel text-white">
      <figcaption className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-white/15 px-4 py-3 sm:px-5 sm:py-4">
        <div><p className="font-semibold">Reliance Industries</p><p className="mt-0.5 text-xs text-market-mist">NSE · Historical practice data</p></div>
        {last && <div className="sm:text-right"><p className="num text-lg font-semibold">{fmt(last.close, 'INR')}</p><p className="text-xs text-market-mist">Close · {fullDate.format(last.time * 1000)}</p></div>}
      </figcaption>
      <div className="px-4 py-3 sm:px-5 sm:py-4">
        {bars && bars.length > 1 && last ? <>
          <PracticeChart bars={bars} />
          <div className="flex justify-between text-xs text-market-mist"><span>{monthDay.format(bars[0].time * 1000)}</span><span>{monthDay.format(last.time * 1000)}</span></div>
        </> : <p role="status" className="grid aspect-[21/8] place-items-center text-sm text-market-mist">{bars ? 'Practice chart unavailable' : 'Loading practice chart…'}</p>}
      </div>
    </figure>
  )
}

export function HeroStage({ cta }: HeroProps) {
  return (
    <section className="bg-market-night text-white">
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-5 pt-26 pb-9 md:min-h-[min(42rem,100svh)] md:grid-cols-2 md:gap-12 md:py-24">
        <HeroCopy cta={cta} />
        <HeroMarketPreview />
      </div>
    </section>
  )
}
