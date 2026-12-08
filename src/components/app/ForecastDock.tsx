// The floating "Forecast" button on a stock page. It opens a small panel: on/off, Quick or Detailed, 1 week or 1 month.
// The choice is kept per stock in this browser.
import { AnimatePresence, motion } from 'motion/react'
import { Sparkles, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { Depth, Horizon } from '../../lib/chartForecast'
import { DUR, EASE } from '../../lib/motion'

export interface ForecastPrefs { on: boolean; depth: Depth; horizon: Horizon }
const DEFAULT: ForecastPrefs = { on: false, depth: 'quick', horizon: '1w' }
const keyFor = (symbol: string) => `kellyos:forecast:${symbol}`

function read(symbol: string): ForecastPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(keyFor(symbol)) ?? 'null') as Partial<ForecastPrefs> | null
    if (!saved) return DEFAULT
    return {
      on: saved.on === true,
      depth: saved.depth === 'detailed' ? 'detailed' : 'quick',
      horizon: saved.horizon === '1m' ? '1m' : '1w',
    }
  } catch { return DEFAULT }
}

/** The forecast settings for one stock, saved in this browser. */
export function useForecastPrefs(symbol: string) {
  const [state, setState] = useState(() => ({ symbol, prefs: read(symbol) }))
  const prefs = state.symbol === symbol ? state.prefs : read(symbol)
  const set = (change: Partial<ForecastPrefs>) => {
    const next = { ...prefs, ...change }
    setState({ symbol, prefs: next })
    try { localStorage.setItem(keyFor(symbol), JSON.stringify(next)) } catch { /* private mode: keep it for this visit */ }
  }
  return [prefs, set] as const
}

const DEPTHS: { id: Depth; label: string; note: string }[] = [
  { id: 'quick', label: 'Quick', note: 'Runs in your browser. The range comes from the model’s past misses, with its track record.' },
  { id: 'detailed', label: 'Detailed', note: 'Asks the server’s model. Shows the model’s own range and a day-by-day table.' },
]

export function ForecastDock({ prefs, onChange, busy, label }: { prefs: ForecastPrefs; onChange: (change: Partial<ForecastPrefs>) => void; busy: boolean; label: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  return (
    <div className="forecast-dock">
      <AnimatePresence>
        {open && (
          <motion.div ref={panel} id={`${id}-panel`} role="dialog" aria-labelledby={`${id}-title`}
            initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: DUR.standard, ease: EASE }} className="forecast-dock-panel">
            <div className="flex items-center justify-between gap-3">
              <h2 id={`${id}-title`} className="text-sm font-semibold">Forecast for {label}</h2>
              <button onClick={() => setOpen(false)} aria-label="Close forecast settings" className="grid size-9 place-items-center rounded-md text-muted hover:bg-sunk hover:text-ink"><X size={16} /></button>
            </div>

            <button role="switch" aria-checked={prefs.on} onClick={() => onChange({ on: !prefs.on })}
              className="mt-3 flex min-h-11 w-full items-center justify-between rounded-md border border-line px-3 text-sm font-semibold hover:bg-sunk">
              <span>Show on chart</span>
              <span className={`forecast-switch ${prefs.on ? 'is-on' : ''}`} aria-hidden><span /></span>
            </button>

            <fieldset className="mt-3">
              <legend className="text-xs font-semibold text-muted">Depth</legend>
              <div className="mt-1 grid grid-cols-2 gap-1 rounded-md border border-line p-0.5">
                {DEPTHS.map((d) => (
                  <button key={d.id} aria-pressed={prefs.depth === d.id} onClick={() => onChange({ depth: d.id, on: true })}
                    className={`min-h-10 rounded text-xs font-semibold ${prefs.depth === d.id ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'}`}>{d.label}</button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-muted">{DEPTHS.find((d) => d.id === prefs.depth)!.note}</p>
            </fieldset>

            <fieldset className="mt-3">
              <legend className="text-xs font-semibold text-muted">How far ahead</legend>
              <div className="mt-1 grid grid-cols-2 gap-1 rounded-md border border-line p-0.5">
                {(['1w', '1m'] as const).map((h) => (
                  <button key={h} aria-pressed={prefs.horizon === h} onClick={() => onChange({ horizon: h, on: true })}
                    className={`min-h-10 rounded text-xs font-semibold ${prefs.horizon === h ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'}`}>{h === '1w' ? '1 week' : '1 month'}</button>
                ))}
              </div>
            </fieldset>
            <p className="mt-3 text-xs text-muted">A model’s guess from past prices. Not advice. Saved for {label} in this browser.</p>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button ref={button} whileTap={{ scale: 0.96 }} onClick={() => setOpen((v) => !v)}
        aria-expanded={open} aria-controls={open ? `${id}-panel` : undefined}
        className={`forecast-dock-button ${prefs.on ? 'is-on' : ''}`}>
        <Sparkles size={16} aria-hidden className={busy ? 'animate-pulse' : ''} />
        <span>Forecast</span>
        <span className="forecast-dock-state">{prefs.on ? (prefs.depth === 'quick' ? 'Quick' : 'Detailed') : 'Off'}</span>
      </motion.button>
    </div>
  )
}
