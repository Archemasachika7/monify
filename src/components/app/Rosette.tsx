/** Looping lines like those on printed money. They are made from math and do not copy any real note. */
const RINGS = Array.from({ length: 10 }, (_, ring) => {
  const turn = (ring / 10) * Math.PI * 2
  const points = Array.from({ length: 121 }, (_, i) => {
    const a = (i / 120) * Math.PI * 2
    const r = 70 * (1 + 0.36 * Math.sin(a * 8 + turn))
    return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
})

/** Decoration only. The color comes from the text color around it. */
export function Rosette({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="-100 -100 200 200" className={className} fill="none" stroke="currentColor" strokeWidth="0.7" aria-hidden>
      {RINGS.map((d) => <path key={d} d={d} />)}
    </svg>
  )
}
