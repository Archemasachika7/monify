// Minimal multi-line SVG chart for the Gym (wealth paths, equity curves). Flat strokes, theme colours.
export interface Series { label: string; values: number[]; className: string; dashed?: boolean }

export function LineChart({ series, log = false, height = 220, split, ariaLabel }: {
  series: Series[]; log?: boolean; height?: number; split?: number; ariaLabel: string
}) {
  const W = 600
  const tf = (v: number) => (log ? Math.log10(Math.max(v, 1e-6)) : v)
  const all = series.flatMap((s) => s.values.map(tf))
  const lo = Math.min(...all), hi = Math.max(...all)
  const span = hi - lo || 1
  const n = Math.max(...series.map((s) => s.values.length))
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W)
  const y = (v: number) => height - 8 - ((tf(v) - lo) / span) * (height - 16)
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full" role="img" aria-label={ariaLabel} preserveAspectRatio="none">
        {split != null && (
          <>
            <rect x={x(split)} y={0} width={W - x(split)} height={height} className="fill-sunk" />
            <text x={x(split) + 6} y={14} className="fill-muted text-[11px]">out of sample</text>
            <text x={6} y={14} className="fill-muted text-[11px]">in sample</text>
          </>
        )}
        {series.map((s) => (
          <polyline key={s.label} fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray={s.dashed ? '5 4' : undefined}
            className={s.className} points={s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} />
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden><line x1="0" y1="3" x2="18" y2="3" strokeWidth="2" strokeDasharray={s.dashed ? '4 3' : undefined} className={s.className} /></svg>
            {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  )
}
