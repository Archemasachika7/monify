import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/** Wait for the visitor to press Play if they prefer less motion or are saving data. */
function waitForVisitor() {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches || connection?.saveData === true
}

/** A silent film, made in /video. It plays only while on screen, and the visitor can always pause it. */
export function LandingFilm() {
  const video = useRef<HTMLVideoElement>(null)
  const [tall] = useState(() => window.matchMedia('(max-width: 620px)').matches)
  const [stopped, setStopped] = useState(waitForVisitor)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const element = video.current
    if (!element || stopped) return
    const observer = new IntersectionObserver(([entry]) => {
      // If the browser blocks automatic playback, the visitor can still press Play.
      if (entry.isIntersecting) void element.play().catch(() => {})
      else element.pause()
    }, { threshold: 0.35 })
    observer.observe(element)
    return () => {
      observer.disconnect()
      element.pause()
    }
  }, [stopped])

  const toggle = () => {
    const element = video.current
    if (!element) return
    if (playing) return setStopped(true)
    setStopped(false)
    void element.play().catch(() => {})
  }

  const shape = tall ? { name: 'tall', width: 1080, height: 1350 } : { name: 'wide', width: 1920, height: 1080 }
  return (
    <section id="film" className="landing-film-section" aria-labelledby="landing-film-title">
      <div className="landing-wrap">
        <div className="landing-film-intro">
          <h2 id="landing-film-title" className="landing-heading">A very short film about money.</h2>
          <p>It asks one question and grows one tree. The film is 24 seconds long, with no sound and made-up prices.</p>
        </div>
        <div className="landing-film">
          <video ref={video} src={`/film/kellyos-${shape.name}.mp4`} poster={`/film/kellyos-${shape.name}.jpg`}
            width={shape.width} height={shape.height} muted loop playsInline preload="none"
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
            aria-label="KellyOS film" aria-describedby="landing-film-description" />
          <button type="button" onClick={toggle} className="landing-film-toggle">
            {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
            {playing ? 'Pause film' : 'Play film'}
          </button>
        </div>
        <p id="landing-film-description" className="sr-only">
          A gardener holds up a giant coin marked with a question mark. The words say “What is money?” The gardener plants the coin and waters it.
          A tree grows with the words “It never grows on trees.” One leaf has a coin on the front, but its back is blank.
          The gardener shakes the tree, and its leaves blow away. The words say “Not mine.” Then one blank leaf flies forward with the words “Not yours, at least.”
          The leaf becomes a page of candlesticks. The gardener stands on the last one, beside the words “So try here.” and the KellyOS logo.
        </p>
      </div>
    </section>
  )
}
