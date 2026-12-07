import { AnimatePresence, motion } from 'motion/react'
import { useId, useState } from 'react'
import { fmt } from '../../lib/money'
import { DUR, EASE, EASE_EXIT } from '../../lib/motion'

type Horizon = '1w' | '1m'
interface Reply {
  symbol: string; horizon: Horizon; steps: number; model: string; from: { close: number; time: number }
  median: number[]; low: number[] | null; high: number[] | null; note: string
}
type State = { kind: 'idle' } | { kind: 'busy'; h: Horizon } | { kind: 'off' } | { kind: 'error'; message: string } | { kind: 'done'; r: Reply }

const LABEL: Record<Horizon, string> = { '1w': '1 week', '1m': '1 month' }

/**
 * "1-week / 1-month simulated forecast" from the server's hosted model (server/forecastApi.ts).
 * Shows only numbers the model sent. When the server has no model key it says so plainly.
 */
export function ForecastButton({ symbol, currency }: { symbol: string; currency: string }) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const id = useId()

  const run = async (h: Horizon) => {
    setState({ kind: 'busy', h })
    try {
      const res = await fetch('/api/forecast', {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ symbol, horizon: h }),
      })
      const j = await res.json().catch(() => ({}))
      if (res.status === 503 && j.setup === false) return setState({ kind: 'off' })
      if (!res.ok) return setState({ kind: 'error', message: j.error ?? 'The forecast could not be made.' })
      setState({ kind: 'done', r: j as Reply })
    } catch {
      setState({ kind: 'error', message: 'Could not reach the server.' })
    }
  }

  return (
    <section className="card p-4" aria-labelledby={`${id}-h`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={`${id}-h`} className="section-title">Simulated forecast</h2>
          <p className="text-xs text-muted">A model’s guess from past prices only. Not advice.</p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Forecast length">
          {(['1w', '1m'] as const).map((h) => (
            <button key={h} type="button" onClick={() => run(h)} disabled={state.kind === 'busy'}
              aria-pressed={state.kind === 'done' && state.r.horizon === h}
              className="min-h-10 rounded-md border border-line px-3 text-sm font-semibold transition-colors duration-150 hover:bg-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dfe650] disabled:opacity-50">
              {state.kind === 'busy' && state.h === h ? 'Working…' : LABEL[h]}
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {state.kind !== 'idle' && state.kind !== 'busy' && (
          <motion.div key={state.kind === 'done' ? `${state.r.horizon}` : state.kind} role="status"
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { duration: DUR.quick + 0.05, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: DUR.quick, ease: EASE_EXIT } }} className="mt-3">
            {state.kind === 'off' && (
              <p className="rounded-lg bg-sunk px-3 py-2.5 text-sm"><span className="font-semibold">Forecast not set up.</span> This server has no forecast model connected yet, so there is nothing to show. No numbers are made up in its place.</p>
            )}
            {state.kind === 'error' && <p className="rounded-lg bg-sunk px-3 py-2.5 text-sm">{state.message}</p>}
            {state.kind === 'done' && <Result r={state.r} currency={currency} />}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

function Result({ r, currency }: { r: Reply; currency: string }) {
  const end = r.median.length - 1
  const W = 320, H = 96, pad = 6
  const all = [r.from.close, ...r.median, ...(r.low ?? []), ...(r.high ?? [])]
  const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1
  const x = (i: number) => pad + (i / (r.median.length)) * (W - 2 * pad)
  const y = (v: number) => H - pad - ((v - lo) / span) * (H - 2 * pad)
  const line = [r.from.close, ...r.median].map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const band = r.low && r.high
    ? `M${x(0)},${y(r.from.close)}` + r.high.map((v, i) => `L${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join('')
      + [...r.low].reverse().map((v, k) => `L${x(r.low!.length - k).toFixed(1)},${y(v).toFixed(1)}`).join('') + 'Z'
    : null
  const change = (r.median[end] / r.from.close - 1) * 100

  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" role="img"
        aria-label={`Simulated path for ${r.steps} trading days, ending near ${fmt(r.median[end], currency)}`}>
        {band && <path d={band} fill="var(--sunk)" stroke="none" />}
        <path d={line} fill="none" stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="4 3" />
        <circle cx={x(0)} cy={y(r.from.close)} r={2.5} fill="var(--ink)" />
      </svg>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-1">
        <div><dt className="text-xs text-muted">Middle path after {r.steps} trading days</dt><dd className="num font-semibold">{fmt(r.median[end], currency)} <span className="text-xs text-muted">({change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(1)}%)</span></dd></div>
        {r.low && r.high && <div><dt className="text-xs text-muted">8 in 10 simulated outcomes</dt><dd className="num">{fmt(r.low[end], currency)} – {fmt(r.high[end], currency)}</dd></div>}
      </dl>
      <p className="text-xs text-muted sm:col-span-2">Model: {r.model}. {r.note}</p>
    </div>
  )
}
