import { useState, type PointerEvent } from 'react'

export interface PlotSeries { name: string; color: string; values: (number | null)[]; dashed?: boolean }
export interface PlotBand { name: string; low: number[]; high: number[]; opacity: number }

const PAD = { top: 10, right: 12, bottom: 22, left: 50 }

/** About four round ticks across a range. */
function ticks(min: number, max: number, target = 4) {
  const rough = (max - min) / target
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough
  const out: number[] = []
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-6; value += step) out.push(Math.abs(value) < step * 1e-6 ? 0 : value)
  return out
}

function Legend({ series, bands, marks }: { series: PlotSeries[]; bands: PlotBand[]; marks?: string }) {
  return (
    <ul className="desk-legend">
      {series.map((item) => (
        <li key={item.name}>
          <svg width="16" height="8" aria-hidden><line x1="0" x2="16" y1="4" y2="4" stroke={item.color} strokeWidth="2" strokeDasharray={item.dashed ? '4 3' : undefined} /></svg>
          {item.name}
        </li>
      ))}
      {bands.map((band) => (
        <li key={band.name}><i style={{ background: 'var(--series-1)', opacity: Math.min(1, band.opacity * 2.2) }} />{band.name}</li>
      ))}
      {marks && <li><svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="4" fill="var(--down)" /></svg>{marks}</li>}
    </ul>
  )
}

/** Lines, shaded bands and threshold lines on one y-axis, with a crosshair readout. */
export function Plot({ width, height, labels, series, bands = [], thresholds = [], marks, format, ariaLabel, includeZero = false }: {
  width: number; height: number; labels: string[]; series: PlotSeries[]; bands?: PlotBand[]
  thresholds?: { value: number; label: string }[]; marks?: { name: string; points: { index: number; value: number }[] }
  format: (value: number) => string; ariaLabel: string; includeZero?: boolean
}) {
  const [hover, setHover] = useState<number | null>(null)
  const showLegend = series.length + bands.length + (marks ? 1 : 0) > 1
  const chartHeight = height - (showLegend ? 24 : 0)
  const innerW = width - PAD.left - PAD.right
  const innerH = chartHeight - PAD.top - PAD.bottom
  if (innerW < 60 || innerH < 40 || labels.length < 2) return null

  const all = [
    ...series.flatMap((item) => item.values), ...bands.flatMap((band) => [...band.low, ...band.high]),
    ...thresholds.map((line) => line.value), ...(marks?.points.map((point) => point.value) ?? []), includeZero ? 0 : null,
  ].filter((value): value is number => value !== null && Number.isFinite(value))
  if (!all.length) return null
  let min = Math.min(...all)
  let max = Math.max(...all)
  const room = (max - min || Math.abs(max) || 1) * 0.06
  min -= room
  max += room

  const x = (i: number) => PAD.left + (i / (labels.length - 1)) * innerW
  const y = (value: number) => PAD.top + (1 - (value - min) / (max - min)) * innerH
  const path = (values: (number | null)[]) => {
    let pen = false
    return values.map((value, i) => {
      if (value === null) { pen = false; return '' }
      const part = `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(value).toFixed(1)}`
      pen = true
      return part
    }).join('')
  }
  const area = (band: PlotBand) => `M${band.high.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('L')}L${band.low.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).reverse().join('L')}Z`
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const i = Math.round(((event.clientX - box.left - PAD.left) / innerW) * (labels.length - 1))
    setHover(Math.max(0, Math.min(labels.length - 1, i)))
  }
  const at = hover !== null && hover < labels.length ? hover : null
  const middle = Math.floor((labels.length - 1) / 2)

  return (
    <div className="relative h-full">
      {showLegend && <Legend series={series} bands={bands} marks={marks?.name} />}
      <svg width={width} height={chartHeight} role="img" aria-label={ariaLabel} className="block touch-pan-y"
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        {ticks(min, max).map((value) => (
          <g key={value}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke="var(--grid)" />
            <text x={PAD.left - 6} y={y(value) + 4} textAnchor="end" className="desk-axis">{format(value)}</text>
          </g>
        ))}
        {bands.map((band) => <path key={band.name} d={area(band)} fill="var(--series-1)" opacity={band.opacity} />)}
        {thresholds.map((line) => (
          <g key={line.label}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(line.value)} y2={y(line.value)} stroke="var(--muted)" strokeWidth="1" />
            <text x={width - PAD.right} y={y(line.value) - 4} textAnchor="end" className="desk-axis">{line.label}</text>
          </g>
        ))}
        {series.map((item) => (
          <path key={item.name} d={path(item.values)} fill="none" stroke={item.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={item.dashed ? '5 4' : undefined} />
        ))}
        {marks?.points.map((point) => (
          <circle key={point.index} cx={x(point.index)} cy={y(point.value)} r="4" fill="var(--down)" stroke="var(--panel)" strokeWidth="2" />
        ))}
        <text x={PAD.left} y={chartHeight - 5} className="desk-axis">{labels[0]}</text>
        {innerW > 260 && <text x={x(middle)} y={chartHeight - 5} textAnchor="middle" className="desk-axis">{labels[middle]}</text>}
        <text x={width - PAD.right} y={chartHeight - 5} textAnchor="end" className="desk-axis">{labels[labels.length - 1]}</text>
        {at !== null && (
          <g pointerEvents="none">
            <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--muted)" />
            {series.map((item) => {
              const value = item.values[at]
              return value === null ? null : <circle key={item.name} cx={x(at)} cy={y(value)} r="4" fill={item.color} stroke="var(--panel)" strokeWidth="2" />
            })}
          </g>
        )}
      </svg>
      {at !== null && (
        <div className="desk-tip" style={{ top: showLegend ? 28 : 6, ...(x(at) > width / 2 ? { left: PAD.left + 4 } : { right: PAD.right + 4 }) }}>
          <b>{labels[at]}</b>
          {series.map((item) => {
            const value = item.values[at]
            return value === null ? null : <span key={item.name}><i style={{ background: item.color }} />{item.name}<em>{format(value)}</em></span>
          })}
          {bands.map((band) => <span key={band.name}>{band.name}<em>{format(band.low[at])} to {format(band.high[at])}</em></span>)}
        </div>
      )}
    </div>
  )
}

export function Histogram({ width, height, bins, ariaLabel }: {
  width: number; height: number; ariaLabel: string
  bins: { from: number; to: number; count: number; normal: number }[]
}) {
  const [hover, setHover] = useState<number | null>(null)
  const chartHeight = height - 24
  const innerW = width - PAD.left - PAD.right
  const innerH = chartHeight - PAD.top - PAD.bottom
  if (innerW < 60 || innerH < 40) return null
  const max = Math.max(...bins.map((bin) => Math.max(bin.count, bin.normal))) * 1.06
  const slot = innerW / bins.length
  const barW = Math.max(1, Math.min(24, slot - 2))
  const center = (i: number) => PAD.left + slot * (i + 0.5)
  const y = (value: number) => PAD.top + (1 - value / max) * innerH
  const pct = (value: number) => `${(value * 100).toFixed(1)}%`
  const bar = (i: number, count: number) => {
    const left = center(i) - barW / 2
    const top = y(count)
    const base = PAD.top + innerH
    const r = Math.min(4, barW / 2, base - top)
    return `M${left},${base}V${top + r}Q${left},${top} ${left + r},${top}H${left + barW - r}Q${left + barW},${top} ${left + barW},${top + r}V${base}Z`
  }
  const tip = hover === null ? null : bins[hover]
  return (
    <div className="relative h-full">
      <ul className="desk-legend">
        <li><i style={{ background: 'var(--series-1)' }} />Actual days</li>
        <li><svg width="16" height="8" aria-hidden><line x1="0" x2="16" y1="4" y2="4" stroke="var(--series-2)" strokeWidth="2" /></svg>Normal curve</li>
      </ul>
      <svg width={width} height={chartHeight} role="img" aria-label={ariaLabel} className="block" onPointerLeave={() => setHover(null)}>
        {ticks(0, max, 3).map((value) => (
          <g key={value}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke="var(--grid)" />
            <text x={PAD.left - 6} y={y(value) + 4} textAnchor="end" className="desk-axis">{value}</text>
          </g>
        ))}
        {bins.map((bin, i) => bin.count > 0 && <path key={bin.from} d={bar(i, bin.count)} fill="var(--series-1)" opacity={hover === null || hover === i ? 1 : 0.55} />)}
        <path d={bins.map((bin, i) => `${i ? 'L' : 'M'}${center(i).toFixed(1)},${y(bin.normal).toFixed(1)}`).join('')} fill="none" stroke="var(--series-2)" strokeWidth="2" strokeLinejoin="round" />
        <text x={PAD.left} y={chartHeight - 5} className="desk-axis">{pct(bins[0].from)}</text>
        <text x={width - PAD.right} y={chartHeight - 5} textAnchor="end" className="desk-axis">{pct(bins[bins.length - 1].to)}</text>
        {bins.map((bin, i) => <rect key={bin.from} x={PAD.left + slot * i} y={PAD.top} width={slot} height={innerH} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />)}
      </svg>
      {tip && (
        <div className="desk-tip" style={{ top: 28, ...(center(hover!) > width / 2 ? { left: PAD.left + 4 } : { right: PAD.right + 4 }) }}>
          <b>{pct(tip.from)} to {pct(tip.to)}</b>
          <span><i style={{ background: 'var(--series-1)' }} />Actual days<em>{tip.count}</em></span>
          <span><i style={{ background: 'var(--series-2)' }} />Normal curve<em>{tip.normal.toFixed(1)}</em></span>
        </div>
      )}
    </div>
  )
}
