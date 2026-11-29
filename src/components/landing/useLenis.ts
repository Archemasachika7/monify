import { useEffect } from 'react'
import Lenis from 'lenis'

// The live Lenis instance, so scroll-driven stages can step with lenis.scrollTo (null when off).
let current: Lenis | null = null
export const getLenis = () => current

// Smooth inertial scrolling, configured the way phenom.com's shipped bundle configures it:
// lerp 0.1, wheelMultiplier 0.7, each wheel delta clamped to ±40px (no runaway flicks),
// touch synced. Off for reduced-motion users.
export function useLenis(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const lenis = new Lenis({
      lerp: 0.1,
      wheelMultiplier: 0.7,
      smoothWheel: true,
      syncTouch: false,
      anchors: true,
      virtualScroll: (e) => {
        if (e.event.type === 'wheel') {
          e.deltaX = Math.sign(e.deltaX) * Math.min(Math.abs(e.deltaX), 40)
          e.deltaY = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 40)
        }
        return true
      },
    })
    current = lenis
    let id = 0
    const raf = (t: number) => { lenis.raf(t); id = requestAnimationFrame(raf) }
    id = requestAnimationFrame(raf)
    return () => { cancelAnimationFrame(id); lenis.destroy(); if (current === lenis) current = null }
  }, [enabled])
}
