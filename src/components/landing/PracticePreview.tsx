import { Wallet } from 'lucide-react'
import { AreaChart } from '../app/AreaChart'

// An example of the account chart people see after they log in: practice cash that starts at ₹10,00,000.
// The figures are made up and say so on the card.
const MOVES = [
  95.2, 96.8, 95.7, 98.1, 97.6, 97.9, 96.4, 100.6, 99.1, 101.8,
  102.6, 100.1, 98.2, 101.7, 103.6, 102.9, 105.3, 106.6, 104.9, 108.4,
  107.0, 103.6, 104.2, 105.3, 109.7, 108.5, 111.4, 110.8, 107.8, 111.1,
  110.0, 112.5,
]
const START = 10_00_000
const POINTS = MOVES.map((move, i) => ({ time: i + 1, close: Math.round(START * (1 + ((move - MOVES[0]) / MOVES[0]) * 0.3)) }))
const rupees = (value: number) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const day = (time: number) => `Day ${time}`

export function PracticePreview() {
  const last = POINTS[POINTS.length - 1].close
  const change = (last / START - 1) * 100

  return (
    <div className="practice-stage">
      <figure className="practice-preview" aria-labelledby="practice-chart-title">
        <figcaption className="practice-preview-cap">
          <span className="practice-preview-icon"><Wallet size={17} aria-hidden /></span>
          <span><strong id="practice-chart-title">Example practice account</strong><span className="practice-preview-note">Made-up figures</span></span>
        </figcaption>
        <div className="practice-preview-content">
          <div className="practice-preview-summary">
            <div className="practice-preview-values">
              <span className="num">{rupees(last)}</span>
              <strong className="num">+{change.toFixed(1)}% since day 1</strong>
            </div>
          </div>
          <div className="practice-preview-chart">
            <AreaChart points={POINTS} up tone="dark" accent="#dfe650" height={184} label="Example practice account value over 32 days" format={rupees} timeFormat={day} />
          </div>
          <div className="practice-preview-axis"><span>Started with {rupees(START)}</span><span>{day(POINTS.length)}</span></div>
        </div>
      </figure>
    </div>
  )
}
