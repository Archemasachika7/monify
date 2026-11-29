// Brand motion identity (motion-design skill, "Corporate" archetype).
// One signature curve for ~80% of motion, three durations, one entrance pattern.
import type { Transition, Variants } from 'motion/react'

export const EASE = [0.2, 0, 0, 1] as const // decelerate: entrances + on-screen
export const EASE_EXIT = [0.3, 0, 1, 1] as const // accelerate: exits
export const DUR = { quick: 0.15, standard: 0.28, slow: 0.5 } as const

export const enter: Transition = { duration: DUR.standard, ease: EASE }
export const exit: Transition = { duration: DUR.quick, ease: EASE_EXIT }

// Entrance pattern: rise 12px + fade. Exits are shorter than entrances.
export const rise: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: enter },
  gone: { opacity: 0, y: -6, transition: exit },
}

// Stagger budget: 50ms per child, total kept under 400ms.
export const stagger = (count: number, base = 0.05): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: Math.min(base, 0.4 / Math.max(count, 1)) } },
})

export const press = { whileTap: { scale: 0.97 }, transition: { duration: DUR.quick, ease: EASE } }
