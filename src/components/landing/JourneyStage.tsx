import { motion, useMotionValueEvent, useScroll, useTransform, type MotionValue } from 'motion/react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { IndexItem } from '../../lib/api'
import { ProductFilm } from '../ProductFilm'
import { ITEMS, Visual } from './FeatureStage'
import { HeroCopy, HeroMarketPreview, type HeroProps } from './HeroStage'
import { getLenis } from './useLenis'

const LAST = ITEMS.length + 1
const MOVE = 0.72
const HOLD = 0.12
const STEP = MOVE + HOLD
const SCREENS = LAST * STEP
const clamp = (value: number) => Math.min(1, Math.max(0, value))
const progress = (time: number, start: number) => clamp(time - start)
const easeOut = (p: number) => 1 - (1 - p) ** 2
const copyIn = (p: number) => clamp((p - 0.48) / 0.52)
const copyOut = (p: number) => 1 - clamp(p / 0.48)
const rest = (scene: number) => scene === 0 ? 0 : scene * STEP - HOLD / 2
const TOPICS = ['Overview', 'Paper orders', ...ITEMS.map((item) => item.topic)]

function timeline(screens: number) {
  const scene = Math.floor(screens / STEP)
  return Math.min(LAST, scene + clamp((screens - scene * STEP) / MOVE))
}

export function JourneyStage({ cta, indices }: HeroProps & { indices: IndexItem[] }) {
  const stage = useRef<HTMLElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: stage, offset: ['start start', 'end end'] })
  // Function transforms keep the pinned stage on the same timeline across browsers.
  const time = useTransform(scrollYProgress, (value) => timeline(clamp(value) * SCREENS))
  const [scene, setScene] = useState(0)
  useMotionValueEvent(time, 'change', (value) => setScene(Math.round(value)))
  const heroOpacity = useTransform(time, (v) => copyOut(progress(v, 0)))
  const heroY = useTransform(time, (v) => -52 * progress(v, 0))
  const artX = useTransform(time, (v) => -44 * progress(v, 0))
  const artY = useTransform(time, (v) => -72 * progress(v, 0))
  const walletBackground = useTransform(time, (v) => progress(v, 0))
  const featureBackground = useTransform(time, (v) => progress(v, 1))
  const walletOpacity = useTransform(time, (v) => copyIn(progress(v, 0)) * copyOut(progress(v, 1)))
  const walletY = useTransform(time, (v) => (1 - progress(v, 0)) * 70 - progress(v, 1) * 45)

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      if ((event.target as Element | null)?.closest('input, textarea, select, [contenteditable]')) return
      const direction = event.key === 'ArrowDown' || event.key === 'PageDown' ? 1
        : event.key === 'ArrowUp' || event.key === 'PageUp' ? -1 : 0
      const rect = stage.current?.getBoundingClientRect()
      const height = viewport.current?.offsetHeight
      if (!direction || !rect || !height || rect.top > 2 || rect.bottom < height - 2) return
      const next = Math.round(time.get()) + direction
      if (next < 0 || next > LAST) return
      event.preventDefault()
      goTo(next)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [time])

  function goTo(next: number) {
    const top = (stage.current?.getBoundingClientRect().top ?? 0) + window.scrollY
    const height = viewport.current?.offsetHeight ?? window.innerHeight
    const target = next > LAST ? top + (SCREENS + 1) * height : top + rest(next) * height
    const lenis = getLenis()
    if (lenis) lenis.scrollTo(target, { duration: 0.8 })
    else window.scrollTo({ top: target, behavior: 'smooth' })
  }

  return (
    <section ref={stage} className="relative" style={{ height: `${(1 + SCREENS) * 100}lvh` }}>
      <span id="features" className="absolute left-0" style={{ top: `${rest(2) * 100}lvh` }} aria-hidden />
      <div ref={viewport} className="sticky top-0 h-lvh overflow-hidden">
        <div className="absolute inset-0 bg-market-night" />
        <motion.div className="absolute inset-0 bg-market-panel" style={{ opacity: walletBackground }} />
        <motion.div className="absolute inset-0 bg-bg" style={{ opacity: featureBackground }} />

        <motion.div className="absolute inset-0 text-white" style={{ opacity: heroOpacity }} inert={scene !== 0} aria-hidden={scene !== 0}>
          <div className="mx-auto grid h-full max-w-6xl grid-cols-[0.9fr_1.1fr] items-center gap-10 px-5 pt-20 pb-24">
            <motion.div style={{ y: heroY }}><HeroCopy cta={cta} /></motion.div>
            <motion.div style={{ x: artX, y: artY }}><HeroMarketPreview /></motion.div>
          </div>
        </motion.div>

        <motion.div className="absolute inset-0 text-white" style={{ opacity: walletOpacity, y: walletY }} inert={scene !== 1} aria-hidden={scene !== 1}>
          <div className="mx-auto grid h-full max-w-6xl grid-cols-2 items-center gap-12 px-5 pt-20 pb-24">
            <div>
              <h2 className="font-display text-[clamp(2.5rem,2rem+2vw,4.25rem)] font-semibold">Place a paper order.</h2>
              <p className="mt-4 max-w-[38ch] text-lg text-market-mist">Choose a stock, review the estimated charges, and see how the fill changes your virtual balance.</p>
            </div>
            <div className="min-w-0 text-ink" aria-hidden>{scene === 1 && <ProductFilm />}</div>
          </div>
        </motion.div>

        {ITEMS.map((item, i) => <Feature key={item.title} i={i} time={time} indices={indices} active={scene === i + 2} />)}

        <nav aria-label="Landing tour" className={`absolute inset-x-0 bottom-5 z-10 mx-auto max-w-6xl px-5 ${scene < 2 ? 'text-white' : 'text-ink'}`}>
          <div className="flex items-center justify-between gap-4 border-t border-current/25 pt-2">
            <ul className={`flex gap-2 xl:gap-4 ${scene < 2 ? 'text-market-mist' : 'text-muted'}`}>
              {TOPICS.map((topic, i) => <li key={topic}>
                <button type="button" onClick={() => goTo(i)} aria-current={scene === i ? 'step' : undefined}
                  className={`min-h-11 border-b-2 px-2 text-sm hover:underline ${scene === i ? `border-current font-semibold ${scene < 2 ? 'text-white' : 'text-ink'}` : 'border-transparent'}`}>{topic}</button>
              </li>)}
            </ul>
            <div className="flex shrink-0 gap-1">
              <button type="button" aria-label="Previous section" disabled={scene === 0} onClick={() => goTo(scene - 1)} className="grid size-11 place-items-center rounded-md hover:bg-current/10 disabled:opacity-35"><ArrowUp size={18} aria-hidden /></button>
              <button type="button" aria-label={scene === LAST ? 'Continue below the tour' : 'Next section'} onClick={() => goTo(scene + 1)} className="grid size-11 place-items-center rounded-md hover:bg-current/10"><ArrowDown size={18} aria-hidden /></button>
            </div>
          </div>
        </nav>
      </div>
    </section>
  )
}

function Feature({ i, time, indices, active }: { i: number; time: MotionValue<number>; indices: IndexItem[]; active: boolean }) {
  const item = ITEMS[i]
  const arrival = (v: number) => progress(v, i + 1)
  const departure = (v: number) => i < ITEMS.length - 1 ? progress(v, i + 2) : 0
  const copyOpacity = useTransform(time, (v) => copyIn(arrival(v)) * copyOut(departure(v)))
  const visualOpacity = useTransform(time, (v) => easeOut(arrival(v)) * (1 - departure(v)))
  const copyY = useTransform(time, (v) => 90 * (1 - arrival(v) - departure(v)))
  const artY = useTransform(time, (v) => 42 * (1 - easeOut(arrival(v)) - easeOut(departure(v))))
  return (
    <div className="absolute inset-0 text-ink" inert={!active} aria-hidden={!active}>
      <div className="mx-auto grid h-full max-w-6xl grid-cols-2 items-center gap-14 px-5 pt-20 pb-24">
        <motion.div style={{ opacity: visualOpacity, y: artY }} className="min-w-0" aria-hidden><Visual i={i} indices={indices} /></motion.div>
        <motion.div style={{ opacity: copyOpacity, y: copyY }}>
          <h2 className="font-display text-[clamp(2.5rem,1.7rem+2.5vw,4rem)] font-semibold">{item.title}</h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-muted">{item.body}</p>
        </motion.div>
      </div>
    </div>
  )
}
