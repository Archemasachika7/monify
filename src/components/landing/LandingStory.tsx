import { ArrowUpRight } from 'lucide-react'
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react'
import { useRef, useState, type ComponentType, type FocusEvent } from 'react'
import { Link } from 'react-router-dom'
import { BacktestPanel, DeskPanel, GymPanel } from './StoryPanels'
import { useFits, useMedia } from './useFits'
import { scrollToNow } from './useLenis'

type Scene = {
  id: string
  title: string
  body: string
  points: [string, string][]
  link: { to: string; label: string }
  Panel: ComponentType<{ draw: MotionValue<number> }>
}

// Menu links use these ids, so keep "scripts" and "gym".
const SCENES: Scene[] = [
  {
    id: 'desk',
    title: 'Tomorrow is never a straight line.',
    body: 'Put charts, volatility, and correlations side by side.',
    points: [['Type a command', 'GP AAPL opens a chart. VOL AAPL opens its volatility.'], ['Keep your place', 'Jump between tools with the keyboard.']],
    link: { to: '/app/desk', label: 'Open Desk' },
    Panel: DeskPanel,
  },
  {
    id: 'scripts',
    title: 'Hope is not proof.',
    body: 'A gain can still be a weak result. Compare it with buy and hold.',
    points: [['Bring your own rule', 'Write it in JavaScript or import Python signals.'], ['See the whole result', 'Review simulated fills, return, and drawdown.']],
    link: { to: '/app/scripts/python', label: 'Open Python Lab' },
    Panel: BacktestPanel,
  },
  {
    id: 'gym',
    title: 'Being right is not enough.',
    body: 'Even with good odds, betting too much can lose money over time.',
    points: [['Practise the maths', 'Run market making and probability drills.'], ['Check your judgement', 'Test your calibration and position sizing.']],
    link: { to: '/app/gym', label: 'Open Quant Gym' },
    Panel: GymPanel,
  },
]
const BACKGROUNDS = ['var(--market-night)', 'var(--market-panel)', 'var(--story-last)']

// Distances are in screen heights. Each scene holds still, then changes to the next.
const HOLD = 0.3
const MOVE = 0.85
const STEP = HOLD + MOVE
const LAST = SCENES.length - 1
const SCREENS = LAST * STEP + HOLD
const restAt = (scene: number) => scene * STEP + HOLD / 2
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const easeOut = (v: number) => 1 - (1 - v) ** 3
const sceneAt = (screens: number) => {
  const scene = Math.floor(screens / STEP)
  return Math.min(LAST, scene + clamp((screens - scene * STEP - HOLD) / MOVE))
}

/**
 * The standard version of the product story, for browsers that cannot show the 3D journey.
 * It uses one fixed stage, except in short windows or when visitors prefer less motion.
 */
export function LandingStory() {
  const still = useMedia('(prefers-reduced-motion: reduce)')
  // Wide screens put the words and panel side by side. Narrow ones stack them.
  const roomy = useFits(42, 38)
  return (
    <section id="features" className="landing-story" aria-labelledby="landing-workspace">
      <div className="story-night">
        <div className="landing-wrap story-intro">
          <h2 id="landing-workspace" className="landing-heading">Make your mistakes on paper.</h2>
          <p>Look at the market, test an idea, then practise choosing how much to risk.</p>
        </div>
      </div>
      {roomy && !still ? <Stage /> : <Flow still={still} />}
    </section>
  )
}

function SceneCopy({ scene }: { scene: Scene }) {
  return (
    <>
      <h3>{scene.title}</h3>
      <p>{scene.body}</p>
      <dl>{scene.points.map(([name, detail]) => <div key={name}><dt>{name}</dt><dd>{detail}</dd></div>)}</dl>
      <Link to={scene.link.to}>{scene.link.label} <ArrowUpRight size={16} aria-hidden /></Link>
    </>
  )
}

/** The amber dot is the visitor. It moves down the line as they scroll. */
function Rail({ travel }: { travel: MotionValue<number> }) {
  const y = useTransform(travel, (v) => `${clamp(v) * 100}%`)
  return <div className="story-rail" aria-hidden><motion.div style={{ y }}><span /></motion.div></div>
}

function Stage() {
  const stage = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: stage, offset: ['start start', 'end end'] })
  const { scrollYProgress: entry } = useScroll({ target: stage, offset: ['start end', 'start start'] })
  // Only the artwork glides. The page keeps its normal scrolling.
  const glide = useSpring(scrollYProgress, { stiffness: 260, damping: 40, mass: 0.5 })
  const time = useTransform(glide, (v) => sceneAt(clamp(v) * SCREENS))
  const travel = useTransform(time, (v) => v / LAST)
  const background = useTransform(time, (v) => {
    const scene = Math.min(LAST - 1, Math.floor(v))
    return `color-mix(in srgb, ${BACKGROUNDS[scene + 1]} ${((v - scene) * 100).toFixed(2)}%, ${BACKGROUNDS[scene]})`
  })
  const [active, setActive] = useState(0)
  useMotionValueEvent(time, 'change', (v) => setActive(Math.round(v)))

  // A keyboard user can reach a link in a hidden scene, so bring that scene into view.
  // The browser also scrolls to a focused link. Wait for that, or it would undo this move.
  const show = (scene: number, target: Element) => {
    if (!target.matches(':focus-visible')) return
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!stage.current || document.activeElement !== target) return
      const { top } = stage.current.getBoundingClientRect()
      const screen = (stage.current.offsetHeight - window.innerHeight) / SCREENS
      if (top <= 0 && Math.abs(sceneAt(-top / screen) - scene) < 0.02) return
      scrollToNow(top + window.scrollY + restAt(scene) * screen)
    }))
  }

  return (
    <div ref={stage} className="story-stage" style={{ height: `calc(${SCREENS * 100}svh + 100lvh)` }}>
      {SCENES.map((scene, i) => <span key={scene.id} id={scene.id} className="story-anchor" style={{ top: `${restAt(i) * 100}svh` }} aria-hidden />)}
      <motion.div className="story-view" style={{ backgroundColor: background }}>
        <Rail travel={travel} />
        {SCENES.map((scene, i) => <StageScene key={scene.id} scene={scene} i={i} time={time} entry={entry} active={active === i} onFocus={(event) => show(i, event.target)} />)}
      </motion.div>
    </div>
  )
}

type StageSceneProps = { scene: Scene; i: number; time: MotionValue<number>; entry: MotionValue<number>; active: boolean; onFocus: (event: FocusEvent<HTMLElement>) => void }

function StageScene({ scene, i, time, entry, active, onFocus }: StageSceneProps) {
  // Use the function form of useTransform. Motion's range form gave the wrong opacity in a fixed stage.
  const arrive = (v: number) => (i === 0 ? 1 : clamp(v - i + 1))
  const leave = (v: number) => (i === LAST ? 0 : clamp(v - i))
  // The old words and panel leave before the new words arrive.
  const wordsIn = (v: number) => clamp((arrive(v) - 0.45) / 0.55)
  const wordsOut = (v: number) => clamp(leave(v) / 0.45)
  const copyY = useTransform(time, (v) => `${((1 - easeOut(wordsIn(v))) - wordsOut(v)) * 100}%`)
  const copyOpacity = useTransform(time, (v) => wordsIn(v) * (1 - wordsOut(v)))
  const panelY = useTransform(time, (v) => `${(1 - easeOut(arrive(v))) * 100 - leave(v) * 12}vh`)
  const panelOpacity = useTransform(time, (v) => 1 - wordsOut(v))
  const panelScale = useTransform([time, entry], ([v, e]: number[]) => (i === 0 ? 0.86 + 0.14 * easeOut(e) : 1) - 0.08 * leave(v))
  const draw = useTransform([time, entry], ([v, e]: number[]) => (i === 0 ? clamp((e - 0.4) / 0.6) : clamp((arrive(v) - 0.35) / 0.65)))
  return (
    <article className="story-scene" data-flip={i % 2 === 1} data-paper={i === LAST} data-active={active} onFocus={onFocus}>
      <div className="story-mask">
        <motion.div className="story-copy" style={{ y: copyY, opacity: copyOpacity }}><SceneCopy scene={scene} /></motion.div>
      </div>
      <motion.div className="story-art" style={{ y: panelY, opacity: panelOpacity, scale: panelScale }}><scene.Panel draw={draw} /></motion.div>
    </article>
  )
}

function Flow({ still }: { still: boolean }) {
  const list = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: list, offset: ['start center', 'end center'] })
  const travel = useTransform(scrollYProgress, (v) => (still ? 0 : v))
  return (
    <div className="story-night">
      <div ref={list} className="landing-wrap story-flow">
        <Rail travel={travel} />
        {SCENES.map((scene, i) => <FlowScene key={scene.id} scene={scene} i={i} still={still} />)}
      </div>
    </div>
  )
}

function FlowScene({ scene, i, still }: { scene: Scene; i: number; still: boolean }) {
  const art = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: art, offset: ['start 90%', 'start 35%'] })
  const draw = useTransform(scrollYProgress, (v) => (still ? 1 : clamp(v)))
  return (
    <article id={scene.id} className="story-scene" data-flip={i % 2 === 1}>
      <div className="story-copy"><SceneCopy scene={scene} /></div>
      <div ref={art} className="story-art"><scene.Panel draw={draw} /></div>
    </article>
  )
}
