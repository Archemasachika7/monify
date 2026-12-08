import { useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'

gsap.registerPlugin(ScrollTrigger, useGSAP)

// "Exploded view": a paper order ticket that comes apart into labelled parts as you scroll, so a
// first-time visitor learns what each line of an order means. Pinned + scrubbed on wide screens
// with motion allowed; everyone else sees the finished exploded layout with no pin.

const PARTS = [
  { row: ['TCS · NSE', '₹2,664.60', '10:42:07'], label: 'Live quote', note: 'The price and the time it was quoted. Delayed quotes say so.' },
  { row: ['Quantity', '5 shares', ''], label: 'How many', note: 'Whole shares, from your practice cash.' },
  { row: ['Order type', 'Market', 'Limit'], label: 'Market or limit', note: 'Market fills at the next price. Limit waits for your price.' },
  { row: ['Charges (est.)', '₹15.98', 'STT · stamp · GST'], label: 'Indian charges', note: 'Worked out the way a real broker bills a delivery trade.' },
  { row: ['You pay', '₹13,338.98', 'FILLED'], label: 'The fill', note: 'Cash goes down, the holding appears, P&L starts counting.' },
] as const

export function ExplodedTicket() {
  const root = useRef<HTMLElement>(null)

  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
      const rows = gsap.utils.toArray<HTMLElement>('.xt-row')
      const labels = gsap.utils.toArray<HTMLElement>('.xt-label')
      gsap.set(labels, { autoAlpha: 0, x: -14 })
      const tl = gsap.timeline({
        defaults: { ease: 'power2.out' },
        scrollTrigger: { trigger: '.xt-pin', start: 'top 12%', end: '+=1100', pin: true, scrub: 0.6 },
      })
      tl.to('.xt-frame', { autoAlpha: 0, scale: 0.96, duration: 0.4 })
        .to(rows, {
          // spread apart mostly downward (the floating nav covers the top), alternate a small sideways shift and tilt
          y: (i) => (i - 1) * 42,
          x: (i) => (i % 2 ? 26 : -26),
          rotation: (i) => (i % 2 ? 1.2 : -1.2),
          duration: 1, stagger: 0.08,
        }, '<0.1')
        .to(labels, { autoAlpha: 1, x: 0, duration: 0.5, stagger: 0.12 }, '-=0.6')
        .to({}, { duration: 0.6 }) // hold the exploded view before the pin lets go
    })
    // Static exploded layout for small screens and reduced motion: labels shown, rows apart.
    mm.add('(max-width: 899px), (prefers-reduced-motion: reduce)', () => {
      gsap.set('.xt-frame', { autoAlpha: 0 })
    })
  }, { scope: root })

  return (
    <section ref={root} className="landing-section" aria-labelledby="xt-title">
      <h2 id="xt-title" className="landing-heading">What's inside one order.</h2>
      <p className="mt-3 max-w-xl text-muted">Every paper order is built from the same five parts. Scroll to take one apart.</p>
      <div className="xt-pin mt-10 flex justify-center py-24 max-[899px]:py-4">
        <div className="relative w-full max-w-md">
          <div aria-hidden className="xt-frame absolute -inset-3 rounded-xl border border-line bg-panel" />
          <ol className="relative flex flex-col gap-1.5 max-[899px]:gap-6">
            {PARTS.map(({ row, label, note }, i) => (
              <li key={label} className="xt-row relative">
                <div className={`grid grid-cols-[1fr_auto] items-baseline gap-x-4 rounded-lg border bg-panel px-4 py-3 ${i === 4 ? 'border-ink' : 'border-line'}`}>
                  <span className="text-sm text-muted">{row[0]}</span>
                  <span className="num text-right font-semibold">{row[1]}</span>
                  {row[2] && (
                    <span className={`col-span-2 mt-0.5 text-right text-xs ${row[2] === 'FILLED' ? 'font-black tracking-[0.12em] text-up' : 'num text-muted'}`}>{row[2]}</span>
                  )}
                </div>
                <div className="xt-label relative mt-2 min-[900px]:absolute min-[900px]:top-1/2 min-[900px]:left-[calc(100%+2.5rem)] min-[900px]:mt-0 min-[900px]:w-60 min-[900px]:-translate-y-1/2">
                  <span aria-hidden className="absolute top-1/2 -left-8 hidden h-px w-6 bg-ink/40 min-[900px]:block" />
                  <p className="text-sm font-semibold"><span className="num text-muted">{String(i + 1).padStart(2, '0')}</span> {label}</p>
                  <p className="text-xs text-muted">{note}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
