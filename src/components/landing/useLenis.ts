import { useEffect } from 'react'
import Lenis from 'lenis'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// The live Lenis instance, so scroll-driven stages can step with lenis.scrollTo (null when off).
let current: Lenis | null = null
export const getLenis = () => current

/** Jump without gliding. A normal jump could be undone by a glide that is still running. */
export function scrollToNow(top: number) {
  if (current) current.scrollTo(top, { immediate: true, force: true })
  else window.scrollTo({ top, behavior: 'instant' })
}

// The wheel glides to a stop, like Phenom's (lerp 0.1). Each turn still moves the normal distance, as on
// Phenom's interview pages. Touch scrolling is left to the phone. Off for reduced-motion users.
export function useLenis(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
      anchors: true,
    })
    current = lenis
    // Keep GSAP ScrollTrigger pins and scrubs in step with the glide.
    lenis.on('scroll', ScrollTrigger.update)
    let id = 0
    const raf = (t: number) => { lenis.raf(t); id = requestAnimationFrame(raf) }
    id = requestAnimationFrame(raf)
    return () => { cancelAnimationFrame(id); lenis.destroy(); if (current === lenis) current = null }
  }, [enabled])
}
