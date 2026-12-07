import { ArrowDown, ArrowUpRight } from 'lucide-react'
import { animate, motion, useMotionValue, useMotionValueEvent, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Label, World } from './marketWorld'
import { getLenis, scrollToNow } from './useLenis'

type Cta = { to: string; label: string }
/** "dark" stops have a dark background, so they need light words. */
type Stop = { id: string; name: string; title: string; body: string; detail?: string; link?: Cta; dark?: boolean }

// Menu links use these ids, so keep "features", "scripts" and "gym".
const STOPS: Stop[] = [
  { id: 'start', name: 'Ask', title: 'What is money?', body: 'Paper, ink and a promise. It works because we trust each other to accept it.', detail: 'KellyOS is where you practise with virtual money.' },
  { id: 'trees', name: 'Wake up', title: 'It never grows on trees.', body: 'Not mine. Not yours, at least.', detail: 'So try here.' },
  {
    id: 'features', name: 'Place it', title: 'A price is an agreement.',
    body: 'Someone buys. Someone sells. Choose a market or limit order, check the estimated charges, then see how it fills.',
    detail: 'Every order uses virtual money.', link: { to: '/app/orders', label: 'Open Orders' },
  },
  {
    id: 'desk', name: 'Read it', title: 'Tomorrow is never a straight line.',
    body: 'Volatility shows how widely prices move. On the Desk, compare it with charts and correlations.',
    detail: 'Type VOL AAPL to open its volatility.', link: { to: '/app/desk', label: 'Open Desk' }, dark: true,
  },
  {
    id: 'scripts', name: 'Test it', title: 'Hope is not proof.',
    body: 'This idea made money, but buy and hold made more. Write a rule in JavaScript, or import signals from Python.',
    detail: 'Review fills, return and drawdown.', link: { to: '/app/scripts/python', label: 'Open Python Lab' },
  },
  {
    id: 'gym', name: 'Size it', title: 'Being right is not enough.',
    body: 'Win 60% of the time, and betting half your money each time still loses over the long run. Practise sizing in Quant Gym.',
    detail: 'Also train market making, probability and calibration.', link: { to: '/app/gym', label: 'Open Quant Gym' },
  },
  { id: 'arrive', name: 'Begin', title: 'Make your mistakes on paper.', body: 'Your demo account starts with ₹10,00,000 and $10,000 in virtual cash.', detail: 'No real money. Just practice.', dark: true },
]

// Rupee notes show their value in many languages. This panel asks our question the same way.
const LANGUAGES = [
  ['hi', 'पैसा क्या है?'], ['bn', 'টাকা কী?'], ['ta', 'பணம் என்றால் என்ன?'], ['te', 'డబ్బు అంటే ఏమిటి?'],
  ['mr', 'पैसा म्हणजे काय?'], ['gu', 'પૈસા શું છે?'], ['kn', 'ಹಣ ಎಂದರೇನು?'], ['pa', 'ਪੈਸਾ ਕੀ ਹੈ?'],
]

// Distances are in screen heights. Each stop holds still, then the camera travels to the next.
const HOLD = 0.35
const MOVE = 1.15
const STEP = HOLD + MOVE
const LAST = STOPS.length - 1
const SCREENS = LAST * STEP + HOLD
const restAt = (stop: number) => (stop === 0 ? 0 : stop * STEP + HOLD / 2)
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const easeOut = (v: number) => 1 - (1 - v) ** 3
const timeAt = (screens: number) => {
  const stop = Math.floor(screens / STEP)
  return Math.min(LAST, stop + clamp((screens - stop * STEP - HOLD) / MOVE))
}

/** The opening and product story, told as one trip through a 3D market. */
export function LandingJourney({ cta, onFail }: { cta: Cta; onFail: () => void }) {
  const track = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] })
  const glide = useSpring(scrollYProgress, { stiffness: 210, damping: 36, mass: 0.6 })
  const time = useTransform(glide, (v) => timeAt(clamp(v) * SCREENS))
  const travel = useTransform(time, (v) => v / LAST)
  const [active, setActive] = useState(0)
  useMotionValueEvent(time, 'change', (v) => setActive(Math.round(v)))

  const go = (stop: number, jump = false) => {
    const element = track.current
    if (!element) return
    const top = element.getBoundingClientRect().top + window.scrollY
    const target = top + (restAt(stop) / SCREENS) * (element.offsetHeight - window.innerHeight)
    const lenis = getLenis()
    if (jump) scrollToNow(target)
    else if (lenis) lenis.scrollTo(target, { duration: Math.min(2.4, 1 + Math.abs(stop - active) * 0.35) })
    else window.scrollTo({ top: target, behavior: 'smooth' })
  }
  // A keyboard user can reach a link at a hidden stop. Wait for the browser's own scroll, then show that stop.
  const show = (stop: number, { target }: FocusEvent<HTMLElement>) => {
    if (!target.matches(':focus-visible')) return
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const element = track.current
      if (!element || document.activeElement !== target) return
      const { top } = element.getBoundingClientRect()
      const screens = (-top / (element.offsetHeight - window.innerHeight)) * SCREENS
      if (screens <= SCREENS && Math.abs(timeAt(Math.max(0, screens)) - stop) < 0.02) return
      go(stop, true)
    }))
  }

  return (
    <section ref={track} className="journey" style={{ height: `calc(${SCREENS * 100}svh + 100lvh)` }} aria-label="A trip through KellyOS">
      {STOPS.map((stop, i) => i > 0 && <span key={stop.id} id={stop.id} className="journey-anchor" style={{ top: `${restAt(i) * 100}svh` }} aria-hidden />)}
      <div className="journey-view">
        <SceneView time={time} active={active} onFail={onFail} />
        {STOPS.map((stop, i) => (
          <Words key={stop.id} i={i} dark={!!stop.dark} time={time} active={active === i} onFocus={(event) => show(i, event)}>
            {i === 0 ? (
              <>
                <h1>{stop.title}</h1>
                {/* From a distance, this looks like a line under the title. Up close, it is made of tiny words. */}
                <span className="journey-micro" aria-hidden>{'paper · ink · a promise · '.repeat(14)}</span>
                <p>{stop.body}</p>
                <p className="journey-detail">{stop.detail}</p>
                <div className="landing-actions">
                  <Link to={cta.to} className="landing-primary">{cta.label} <ArrowUpRight size={18} aria-hidden /></Link>
                  <a href="#trees" className="landing-secondary">Find out <ArrowDown size={16} aria-hidden /></a>
                </div>
                <ul className="journey-languages" aria-label="The same question in other languages">
                  {LANGUAGES.map(([lang, question]) => <li key={lang} lang={lang}>{question}</li>)}
                </ul>
              </>
            ) : (
              <>
                <h2>{stop.title}</h2>
                <p>{stop.body}</p>
                {stop.detail && <p className="journey-detail">{stop.detail}</p>}
                {(stop.link || i === LAST) && <div className="landing-actions">
                  {stop.link
                    ? <Link to={stop.link.to} className="journey-link">{stop.link.label} <ArrowUpRight size={17} aria-hidden /></Link>
                    : <Link to={cta.to} className="landing-primary">{cta.label} <ArrowUpRight size={18} aria-hidden /></Link>}
                </div>}
              </>
            )}
          </Words>
        ))}
        <RouteMap travel={travel} active={active} go={go} />
        <p className="journey-note">This market and its numbers are made up.</p>
      </div>
    </section>
  )
}

type WordsProps = { i: number; dark: boolean; time: MotionValue<number>; active: boolean; onFocus: (event: FocusEvent<HTMLElement>) => void; children: ReactNode }

/** Words leave before the camera moves fast, then return once it slows down. */
function Words({ i, dark, time, active, onFocus, children }: WordsProps) {
  // Use the function form of useTransform. Motion's range form gave the wrong opacity in a fixed stage.
  const arrive = (v: number) => (i === 0 ? 1 : clamp((v - i + 0.3) / 0.3))
  const leave = (v: number) => (i === LAST ? 0 : clamp((v - i) / 0.26))
  const opacity = useTransform(time, (v) => arrive(v) * (1 - leave(v)))
  const transform = useTransform(time, (v) => `translateY(${(1 - easeOut(arrive(v))) * 72 - leave(v) * 56}px) scale(${1 + leave(v) * 0.06})`)
  return (
    <div className="journey-words" data-active={active} data-dark={dark} data-first={i === 0} onFocus={onFocus}>
      <motion.div style={{ opacity, transform }}>{children}</motion.div>
    </div>
  )
}

/** The trip so far. Each stop is also a button. */
function RouteMap({ travel, active, go }: { travel: MotionValue<number>; active: number; go: (stop: number) => void }) {
  const along = useTransform(travel, (v) => `translateX(${v * 100}%)`)
  const across = useTransform(travel, (v) => `scaleX(${v})`)
  return (
    <>
      <nav className="journey-route" aria-label="Stops on this trip">
        <ol>
          {STOPS.map((stop, i) => (
            <li key={stop.id}>
              <button type="button" onClick={() => go(i)} aria-current={active === i ? 'step' : undefined}>{stop.name}</button>
            </li>
          ))}
        </ol>
        <div className="journey-track" aria-hidden><motion.div style={{ transform: along }}><span /></motion.div></div>
      </nav>
      <div className="journey-progress" aria-hidden><motion.div style={{ transform: across }} /></div>
    </>
  )
}

function SceneView({ time, active, onFail }: { time: MotionValue<number>; active: number; onFail: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const marks = useRef<(HTMLSpanElement | null)[]>([])
  const [labels, setLabels] = useState<Label[]>([])
  const [ready, setReady] = useState(false)
  const intro = useMotionValue(0)
  const pointerX = useSpring(0, { stiffness: 60, damping: 18 })
  const pointerY = useSpring(0, { stiffness: 60, damping: 18 })
  const fail = useRef(onFail)
  useEffect(() => { fail.current = onFail }, [onFail])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let world: World | null = null
    let list: Label[] = []
    let frame = 0
    let last = 0
    let slow = 0
    let seen = true
    let stopped = false
    let opening: { stop: () => void } | undefined
    let density = Math.min(window.devicePixelRatio || 1, window.innerWidth < 1024 ? 1.5 : 1.75)

    const render = (now: number) => {
      frame = 0
      if (!world || !seen || document.hidden) return
      // If drawing cannot keep up, use fewer pixels. Gaps over 100 ms are pauses, not slow frames.
      const gap = now - last
      last = now
      if (gap < 100) slow = gap > 24 ? slow + 1 : Math.max(0, slow - 1)
      if (slow > 12 && density > 0.8) {
        density = Math.max(0.8, density * 0.75)
        slow = 0
        world.resize(element.clientWidth, element.clientHeight, density)
      }
      const at = time.get()
      world.draw({ time: at, intro: intro.get(), pointerX: pointerX.get(), pointerY: pointerY.get() })
      for (const [i, label] of list.entries()) {
        const mark = marks.current[i]
        if (!mark) continue
        const shown = clamp(1 - Math.abs(at - label.stop) / 0.1)
        const spot = shown > 0 ? world.place(label) : null
        mark.style.opacity = spot ? String(shown) : '0'
        if (spot) mark.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -100%)`
      }
    }
    const request = () => { if (!frame) frame = requestAnimationFrame(render) }
    const measure = () => {
      world?.resize(element.clientWidth, element.clientHeight, density)
      request()
    }
    const unsubscribe = [time, intro, pointerX, pointerY].map((value) => value.on('change', request))
    const sizes = new ResizeObserver(measure)
    sizes.observe(element)
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      if (seen) request()
    })
    sight.observe(element)
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !seen) return
      pointerX.set((event.clientX / window.innerWidth) * 2 - 1)
      pointerY.set((event.clientY / window.innerHeight) * 2 - 1)
    }
    const lost = (event: Event) => {
      event.preventDefault()
      world = null
      fail.current()
    }
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('visibilitychange', request)
    element.addEventListener('webglcontextlost', lost)

    void import('./marketWorld').then(({ createWorld, LABELS }) => {
      if (stopped) return
      world = createWorld(element)
      list = LABELS
      setLabels(LABELS)
      measure()
      setReady(true)
      // Someone who starts partway down the page should not have to wait for the opening.
      if (time.get() > 0.05) intro.set(1)
      else opening = animate(intro, 1, { duration: 2.6, ease: [0.23, 1, 0.32, 1] })
    }).catch((error: unknown) => {
      if (stopped) return
      console.warn('The 3D view could not start, so the standard page is shown.', error)
      fail.current()
    })

    return () => {
      stopped = true
      opening?.stop()
      cancelAnimationFrame(frame)
      unsubscribe.forEach((off) => off())
      sizes.disconnect()
      sight.disconnect()
      window.removeEventListener('pointermove', move)
      document.removeEventListener('visibilitychange', request)
      element.removeEventListener('webglcontextlost', lost)
      world?.destroy()
    }
  }, [time, intro, pointerX, pointerY])

  return (
    <div className="journey-scene" data-ready={ready} aria-hidden>
      <canvas ref={canvas} />
      {labels.map((label, i) => (
        <span key={`${label.stop}-${label.text}`} ref={(mark) => { marks.current[i] = mark }} className="journey-label" data-active={label.stop === active}>
          {label.text}{label.value && <b className="num">{label.value}</b>}
        </span>
      ))}
    </div>
  )
}
