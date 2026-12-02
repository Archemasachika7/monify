import { ArrowDown, ArrowUpRight } from 'lucide-react'
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react'
import { useLayoutEffect, useRef, useState, type FocusEvent } from 'react'
import { Link } from 'react-router-dom'
import { PracticePreview } from './PracticePreview'
import { scrollToNow } from './useLenis'

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/**
 * The opening stays fixed while the rest of the page rises over it.
 * The words slide up and the chart flies off up and to the left. With reduced motion, it scrolls as normal.
 */
export function LandingHero({ cta }: { cta: { to: string; label: string } }) {
  const still = useReducedMotion()
  const hero = useRef<HTMLElement>(null)
  const art = useRef<HTMLDivElement>(null)
  // A tall opening scrolls to its end before it is fixed, so nothing in it is cut off.
  const [hold, setHold] = useState(0)
  const start = useMotionValue(0)
  const span = useMotionValue(1)
  const { scrollY } = useScroll()

  useLayoutEffect(() => {
    const element = hero.current
    if (!element) return
    let width = 0
    const measure = () => {
      // A phone's address bar changes only the height. Ignore that, or the opening would jump.
      if (window.innerWidth === width && window.matchMedia('(pointer: coarse)').matches) return
      width = window.innerWidth
      update()
    }
    const update = () => {
      const extra = Math.max(0, element.offsetHeight - window.innerHeight)
      setHold(extra)
      start.set(extra)
      span.set(Math.max(1, element.offsetHeight - extra))
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [start, span])

  const exit = useTransform([scrollY, start, span], ([y, from, distance]: number[]) => clamp((y - from) / distance))
  const glide = useSpring(exit, { stiffness: 260, damping: 40, mass: 0.5 })
  const copyY = useTransform(glide, (v) => `${-100 * v}%`)
  const copyOpacity = useTransform(glide, (v) => 1 - clamp(v / 0.35))
  const artX = useTransform(glide, (v) => `${-45 * v}vw`)
  const artY = useTransform(glide, (v) => `${-75 * v}vh`)
  const artTurn = useTransform(glide, (v) => -10 * v)
  const artScale = useTransform(glide, (v) => 1 - 0.12 * v)
  const artOpacity = useTransform(glide, (v) => 1 - clamp((v - 0.5) / 0.4))
  const background = useTransform(glide, (v) => `color-mix(in srgb, var(--market-panel) ${(v * 100).toFixed(2)}%, var(--market-night))`)

  // A keyboard user can tab back to a link here after it has gone, so bring it back.
  const show = (event: FocusEvent<HTMLElement>) => {
    const { target } = event
    if (still || !target.matches(':focus-visible')) return
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement !== target || window.scrollY <= start.get() + 1) return
      scrollToNow(art.current?.contains(target) ? start.get() : 0)
    }))
  }

  return (
    <motion.section ref={hero} className="landing-hero" data-still={!!still} aria-labelledby="landing-title" onFocus={show}
      style={still ? undefined : { top: -hold, backgroundColor: background }}>
      <div className="landing-wrap landing-hero-layout">
        <motion.div className="landing-hero-copy" style={still ? undefined : { y: copyY, opacity: copyOpacity }}>
          <h1 id="landing-title">What is money?</h1>
          <p className="landing-hero-description">Paper, ink and a promise. It never grows on trees. Not mine. Not yours, at least. So try here, with virtual money.</p>
          <div className="landing-actions">
            <Link to={cta.to} className="landing-primary">{cta.label} <ArrowUpRight size={18} aria-hidden /></Link>
            <a href="#features" className="landing-secondary">Explore the tools <ArrowDown size={16} aria-hidden /></a>
          </div>
        </motion.div>
        <motion.div ref={art} className="landing-hero-art" style={still ? undefined : { x: artX, y: artY, rotate: artTurn, scale: artScale, opacity: artOpacity }}>
          <PracticePreview />
        </motion.div>
      </div>
    </motion.section>
  )
}
