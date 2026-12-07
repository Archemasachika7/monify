// The India / US switch on Home and Holdings. The highlight slides across, and the new country's flag
// turns over into place as it lands. Flags are drawn here because Windows shows flag emoji as plain letters.
import { motion } from 'motion/react'
import { DUR, EASE } from '../../lib/motion'

export type MarketCur = 'INR' | 'USD'

function IndiaFlag() {
  const spokes = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 12)
  return (
    <svg viewBox="0 0 30 20" aria-hidden className="market-flag">
      <rect width="30" height="20" fill="#ff9933" />
      <rect y="6.67" width="30" height="6.67" fill="#ffffff" />
      <rect y="13.33" width="30" height="6.67" fill="#138808" />
      <circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" strokeWidth="0.55" />
      {spokes.map((a) => (
        <line key={a} x1={15 - Math.cos(a) * 2.6} y1={10 - Math.sin(a) * 2.6} x2={15 + Math.cos(a) * 2.6} y2={10 + Math.sin(a) * 2.6} stroke="#000080" strokeWidth="0.3" />
      ))}
    </svg>
  )
}

function UsFlag() {
  const stripe = 20 / 13
  return (
    <svg viewBox="0 0 30 20" aria-hidden className="market-flag">
      <rect width="30" height="20" fill="#ffffff" />
      {Array.from({ length: 7 }, (_, i) => <rect key={i} y={i * 2 * stripe} width="30" height={stripe} fill="#b22234" />)}
      <rect width="12" height={stripe * 7} fill="#3c3b6e" />
      {Array.from({ length: 12 }, (_, i) => (
        <circle key={i} cx={1.6 + (i % 4) * 2.9 + (Math.floor(i / 4) % 2) * 1.45} cy={1.8 + Math.floor(i / 4) * 3.2} r="0.55" fill="#ffffff" />
      ))}
    </svg>
  )
}

const MARKETS: { id: MarketCur; label: string; Flag: () => React.JSX.Element }[] = [
  { id: 'INR', label: 'India', Flag: IndiaFlag },
  { id: 'USD', label: 'US', Flag: UsFlag },
]

export function MarketSwitch({ value, onChange, id, variant = 'panel', money = false }: {
  value: MarketCur; onChange: (value: MarketCur) => void; id: string
  /** "note" for the account card on Home, "panel" for ordinary pages. */
  variant?: 'note' | 'panel'
  /** Show the currency sign after the name: "India ₹", "US $". */
  money?: boolean
}) {
  return (
    <div className={`market-switch market-switch-${variant}`} role="tablist" aria-label="Market">
      {MARKETS.map(({ id: market, label, Flag }) => {
        const on = value === market
        return (
          <button key={market} role="tab" aria-selected={on} onClick={() => onChange(market)} className={on ? 'is-on' : ''}>
            {on && <motion.span layoutId={id} className="market-switch-pill" transition={{ duration: DUR.slow, ease: EASE }} />}
            {/* The new flag turns over while the highlight travels to it. */}
            <motion.span key={on ? 'on' : 'off'} className="market-switch-flag"
              initial={on ? { rotateY: -180, scale: 0.7 } : false} animate={{ rotateY: 0, scale: 1 }}
              transition={{ duration: DUR.slow, ease: EASE, delay: 0.06 }}>
              <Flag />
            </motion.span>
            <span className="relative">{label}{money ? (market === 'INR' ? ' ₹' : ' $') : ''}</span>
          </button>
        )
      })}
    </div>
  )
}
