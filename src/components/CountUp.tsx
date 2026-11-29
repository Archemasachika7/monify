import { animate, useInView, useMotionValue, useReducedMotion, useTransform, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { EASE } from '../lib/motion'

export function CountUp({ value, digits = 2, className = '' }: { value: number; digits?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  const reduce = useReducedMotion()
  const mv = useMotionValue(reduce ? value : 0)
  const text = useTransform(mv, (v) => v.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits }))
  useEffect(() => {
    if (!inView) return
    if (reduce) { mv.set(value); return }
    const c = animate(mv, value, { duration: 0.6, ease: EASE })
    return () => c.stop()
  }, [inView, value, reduce, mv])
  return <motion.span ref={ref} className={`num ${className}`}>{text}</motion.span>
}
