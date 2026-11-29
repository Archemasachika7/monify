import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Measures its own box so charts draw at true size and text never stretches. */
export function Sized({ children, className = '', minHeight = 120 }: {
  children: (width: number, height: number) => ReactNode; className?: string; minHeight?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width: Math.floor(width), height: Math.floor(height) })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className={`relative min-w-0 flex-1 ${className}`} style={{ minHeight }}>
      <div className="absolute inset-0">{size.width > 0 && size.height > 0 && children(size.width, size.height)}</div>
    </div>
  )
}

export function Stats({ items }: { items: [label: string, value: ReactNode, hint?: string][] }) {
  return (
    <dl className="desk-stats">
      {items.map(([label, value, hint]) => (
        <div key={label} title={hint}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="desk-note">{children}</p>
}

export function Empty({ children, busy = false }: { children: ReactNode; busy?: boolean }) {
  return <div className="desk-empty" role={busy ? 'status' : 'alert'}>{children}</div>
}

export function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void
}) {
  return (
    <div className="desk-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  )
}

/** Signed change. The sign and arrow carry the direction, so colour is never the only cue. */
export function Change({ value, digits = 2 }: { value: number | null; digits?: number }) {
  if (value === null) return <span className="desk-muted">—</span>
  const tone = value > 0 ? 'desk-up' : value < 0 ? 'desk-down' : 'desk-muted'
  return <span className={tone}>{value > 0 ? '▲ +' : value < 0 ? '▼ −' : ''}{Math.abs(value).toFixed(digits)}%</span>
}
