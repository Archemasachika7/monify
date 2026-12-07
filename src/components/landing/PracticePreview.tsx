import { CandlestickChart } from 'lucide-react'
import { useState } from 'react'
import { AreaChart } from '../app/AreaChart'

const SAMPLE = [
  95.2, 96.8, 95.7, 98.1, 97.6, 97.9, 96.4, 100.6, 99.1, 101.8,
  102.6, 100.1, 98.2, 101.7, 103.6, 102.9, 105.3, 106.6, 104.9, 108.4,
  107.0, 103.6, 104.2, 105.3, 109.7, 108.5, 111.4, 110.8, 107.8, 111.1,
  110.0, 112.5,
].map((close, i) => ({ time: i + 1, close }))
const WINDOWS = [8, 16, 32] as const
const format = (value: number) => value.toFixed(2)
const session = (time: number) => `Session ${time}`

export function PracticePreview() {
  const [window, setWindow] = useState<(typeof WINDOWS)[number]>(32)
  const points = SAMPLE.slice(-window)
  const first = points[0]
  const last = points[points.length - 1]
  const change = (last.close / first.close - 1) * 100

  return (
    <div className="practice-stage">
      <figure className="practice-preview" aria-labelledby="practice-chart-title">
        <figcaption className="practice-preview-cap">
          <span className="practice-preview-icon"><CandlestickChart size={17} aria-hidden /></span>
          <span><strong id="practice-chart-title">KellyOS practice index</strong><span className="practice-preview-note">Fictional market data · index points</span></span>
          <span className="practice-preview-unit num" aria-hidden>KOS·SIM</span>
        </figcaption>
        <div className="practice-preview-content">
          <div className="practice-preview-summary">
            <div aria-live="polite" className="practice-preview-values">
              <span className="num">{format(last.close)}</span>
              <strong className="num" data-down={change < 0 || undefined}><span aria-hidden>{change >= 0 ? '▲ ' : '▼ '}</span>{change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(2)}%</strong>
            </div>
            <div role="group" aria-label="Number of sessions" className="practice-preview-ranges">
              {WINDOWS.map((value) => <button key={value} type="button" aria-label={`${value} sessions`} aria-pressed={value === window} onClick={() => setWindow(value)}>{value}S</button>)}
            </div>
          </div>
          <div className="practice-preview-chart">
            <AreaChart key={window} points={points} up={change >= 0} tone="dark" accent="#dfe650" height={184} label="Fictional KellyOS practice index" format={format} timeFormat={session} />
          </div>
          <div className="practice-preview-axis"><span>{session(first.time)}</span><span>{session(last.time)}</span></div>
        </div>
        <dl className="practice-preview-stats">
          <div><dt>Start</dt><dd className="num">{format(first.close)}</dd></div>
          <div><dt>Low close</dt><dd className="num">{format(Math.min(...points.map((point) => point.close)))}</dd></div>
          <div><dt>High close</dt><dd className="num">{format(Math.max(...points.map((point) => point.close)))}</dd></div>
        </dl>
      </figure>
    </div>
  )
}
