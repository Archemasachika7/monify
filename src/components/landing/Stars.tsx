import { useMemo } from 'react'

// Flat twinkling dots for dark scenes. Deterministic layout (no Math.random per render).
export function Stars({ count = 70 }: { count?: number }) {
  const dots = useMemo(() => Array.from({ length: count }, (_, i) => {
    const r = (n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x) }
    return { left: r(1) * 100, top: r(2) * 100, size: r(3) > 0.85 ? 3 : r(3) > 0.5 ? 2 : 1, delay: r(4) * 3.2 }
  }), [count])
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {dots.map((d, i) => (
        <span key={i} className="twinkle absolute rounded-full bg-white"
          style={{ left: `${d.left}%`, top: `${d.top}%`, width: d.size, height: d.size, animationDelay: `${d.delay}s` }} />
      ))}
    </div>
  )
}
