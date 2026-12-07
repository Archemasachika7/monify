import { motion, useMotionValueEvent, useScroll, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useMedia } from './useFits'

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const easeOut = (v: number) => 1 - (1 - v) ** 3
/** The film plays between these points. Before and after them, it holds still. */
const FIRST = 0.1
const FINAL = 0.92

/** The same silent film, moved forwards and backwards by scrolling. These copies have more full frames, so they move smoothly. */
export function FilmTravel() {
  const tall = useMedia('(max-width: 620px)')
  const shape = tall ? { name: 'tall', width: 1080, height: 1350 } : { name: 'wide', width: 1920, height: 1080 }
  const track = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const { scrollYProgress: enter } = useScroll({ target: track, offset: ['start end', 'start start'] })
  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] })
  const glide = useSpring(scrollYProgress, { stiffness: 260, damping: 40, mass: 0.5 })
  const played = useTransform(glide, (v) => clamp((v - FIRST) / (FINAL - FIRST)))
  const progress = useTransform(played, (v) => `scaleX(${v})`)
  const dot = useTransform(played, (v) => `translateX(${v * 100}%)`)
  // The film starts tilted away, then turns to face the visitor.
  const transform = useTransform(enter, (v) => {
    const t = easeOut(clamp((v - 0.1) / 0.9))
    return `translateY(${(1 - t) * 12}vh) rotateX(${(1 - t) * 48}deg) scale(${0.62 + 0.38 * t})`
  })

  const seek = () => {
    const element = video.current
    // Wait for each move to finish before starting another, or the film can freeze during fast scrolling.
    if (!element || element.readyState < 1 || element.seeking || !Number.isFinite(element.duration)) return
    const target = played.get() * Math.max(0, element.duration - 0.05)
    if (Math.abs(element.currentTime - target) > 1 / 60) element.currentTime = target
  }
  useMotionValueEvent(played, 'change', seek)

  useEffect(() => {
    const element = video.current
    const section = track.current
    if (!element || !section) return
    // Load the film shortly before it is needed.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      element.preload = 'auto'
      element.load()
    }, { rootMargin: '120% 0px' })
    observer.observe(section)
    return () => observer.disconnect()
  }, [shape.name])

  return (
    <section id="film" className="film-travel" aria-labelledby="landing-film-title">
      <div className="landing-wrap landing-film-intro">
        <h2 id="landing-film-title" className="landing-heading">A very short film about money.</h2>
        <p>Scroll down to play it. Scroll up to put the leaves back on the tree.</p>
      </div>
      <div ref={track} className="film-track">
        <div className="film-view">
          <motion.div className="film-plate" data-tall={tall} style={{ transform }}>
            <video key={shape.name} ref={video} src={`/film/kellyos-${shape.name}-scroll.mp4`} poster={`/film/kellyos-${shape.name}-start.jpg`}
              width={shape.width} height={shape.height} muted playsInline preload="none"
              onLoadedData={seek} onSeeked={seek}
              aria-label="KellyOS film" aria-describedby="landing-film-description" />
            <div className="film-time" aria-hidden>
              <motion.div className="film-time-line" style={{ transform: progress }} />
              <motion.div className="film-time-dot" style={{ transform: dot }}><span /></motion.div>
            </div>
          </motion.div>
        </div>
      </div>
      <p id="landing-film-description" className="sr-only">
        A gardener holds up a giant coin marked with a question mark. The words say “What is money?” The gardener plants the coin and waters it.
        A tree grows with the words “It never grows on trees.” One leaf has a coin on the front, but its back is blank.
        The gardener shakes the tree, and its leaves blow away. The words say “Not mine.” Then one blank leaf flies forward with the words “Not yours, at least.”
        The leaf becomes a page of candlesticks. The gardener stands on the last one, beside the words “So try here.” and the KellyOS logo.
        The film has no sound, and its prices are made up.
      </p>
    </section>
  )
}
