import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FastForward, Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  buildReplay, executionStats, REPLAY_CASES, REPLAY_SIZES,
  type Depth, type ReplayCase, type Side,
} from '../../lib/orderBookReplay'

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const preciseUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 })
const money = (cents: number) => usd.format(cents / 100)
const controls = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-semibold disabled:opacity-40'
const neutral = controls + ' border-line hover:bg-sunk'
const primary = controls + ' border-transparent bg-accent text-on-accent hover:opacity-90'
const scenarios = Object.keys(REPLAY_CASES) as ReplayCase[]

export function OrderBookReplay() {
  const [scenario, setScenario] = useState<ReplayCase>('balanced')
  const [side, setSide] = useState<Side>('buy')
  const [quantity, setQuantity] = useState<typeof REPLAY_SIZES[number]>(90)
  const [step, setStep] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const replay = useMemo(() => buildReplay(scenario, side, quantity), [scenario, side, quantity])
  const last = replay.frames.length - 1
  const started = step >= 0
  const complete = step === last
  const frame = replay.frames[step] ?? replay.initial
  const previous = replay.frames[step - 1] ?? replay.initial
  const filledNow = frame.filled - previous.filled

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    if (!playing || step < 0 || step >= last) return
    const timer = setTimeout(() => {
      setStep(step + 1)
      if (step + 1 === last) setPlaying(false)
    }, 950)
    return () => clearTimeout(timer)
  }, [playing, step, last])

  function seek(next: number) {
    setPlaying(false)
    setStep(next)
  }

  const scale = Math.max(...frame.bids.map((level) => level.quantity), ...frame.asks.map((level) => level.quantity))

  return (
    <div className="space-y-4">
      <section aria-label="Replay settings" className="overflow-hidden rounded-xl bg-market-night text-white">
        <div className="flex flex-wrap items-start justify-between gap-4 p-4 sm:p-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-market-mist">Simulated market · Price–time priority</p>
            <h2 className="mt-2 font-display text-2xl font-semibold sm:text-3xl">Cross now or wait in line?</h2>
            <p className="mt-2 max-w-xl text-sm text-market-mist">Join the best quote. At the deadline, any shares still waiting execute at the available prices.</p>
          </div>
          {started && <button type="button" onClick={() => seek(-1)} className={controls + ' border-white/25 hover:bg-white/10'}><RotateCcw size={14} aria-hidden /> Reset replay</button>}
        </div>

        <fieldset disabled={started} className="grid gap-px border-t border-white/15 bg-white/15 sm:grid-cols-3">
          <legend className="sr-only">Market scenario</legend>
          {scenarios.map((key) => (
            <label key={key} className="flex min-h-16 items-center gap-3 bg-market-panel px-4 py-2 has-checked:bg-market-paper has-checked:text-market-night sm:px-6">
              <input type="radio" name="market-scenario" checked={scenario === key} onChange={() => setScenario(key)} className="size-4 shrink-0 accent-accent" />
              <span>
                <span className="block text-sm font-semibold">{REPLAY_CASES[key].name}</span>
                <span className="block text-xs opacity-80">{REPLAY_CASES[key].description}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="card min-w-0 overflow-hidden" aria-labelledby="replay-book">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 id="replay-book" className="font-semibold">Order book</h2>
            <span className="num font-mono text-xs text-muted">Spread {money(frame.spread)}</span>
          </div>
          <div className="grid grid-cols-2 divide-x divide-line">
            <BookHalf title="Bids" levels={frame.bids} scale={scale} side="bid" />
            <BookHalf title="Asks" levels={frame.asks} scale={scale} side="ask" />
          </div>
          <p className="border-t border-line px-4 py-2 text-xs text-muted">Best prices first. Highlighted volume includes your order.</p>
        </section>

        <section className="card flex min-w-0 flex-col" aria-labelledby="replay-ticket">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 id="replay-ticket" className="font-semibold">Order ticket</h2>
            <span className="num text-xs text-muted">Arrival midpoint {money(replay.midpoint)}</span>
          </div>
          <div className="space-y-4 p-4">
            <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-3">
              <fieldset disabled={started}>
                <legend className="mb-1.5 text-xs font-medium text-muted">Side</legend>
                <div className="flex gap-1">
                  {(['buy', 'sell'] as const).map((value) => (
                    <label key={value} className="flex min-h-11 flex-1 items-center justify-center rounded-md border border-line px-2 text-sm font-semibold capitalize has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent">
                      <input type="radio" name="order-side" checked={side === value} onChange={() => setSide(value)} className="sr-only" />{value}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="min-w-0 text-xs font-medium text-muted">Shares
                <select value={quantity} disabled={started} onChange={(event) => {
                  const size = REPLAY_SIZES.find((option) => option === Number(event.target.value))
                  if (size !== undefined) setQuantity(size)
                }} className="num mt-1.5 min-h-11 w-full rounded-md border border-line bg-panel px-2 text-sm text-ink">
                  {REPLAY_SIZES.map((size) => <option key={size}>{size}</option>)}
                </select>
              </label>
            </div>

            <dl className="grid grid-cols-3 gap-2 rounded-lg bg-sunk p-3">
              {[
                ['Limit price', money(replay.quote)],
                ['Ahead of you', frame.queueAhead == null ? '—' : String(frame.queueAhead)],
                ['Filled', `${frame.filled}/${quantity}`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="num mt-1 font-mono text-sm font-semibold sm:text-base">{value}</dd>
                </div>
              ))}
            </dl>

            {started ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => seek(step - 1)} disabled={step === 0} className={neutral} aria-label="Previous event"><ChevronLeft size={17} aria-hidden /></button>
                <button type="button" onClick={() => setPlaying(!playing)} disabled={complete} aria-pressed={playing} className={neutral}>
                  {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}{playing ? 'Pause' : 'Play'}
                </button>
                <button type="button" onClick={() => seek(step + 1)} disabled={complete} className={primary}>Next event<ChevronRight size={16} aria-hidden /></button>
                <button type="button" onClick={() => seek(last)} disabled={complete} className={neutral}><FastForward size={15} aria-hidden /> Finish</button>
              </div>
            ) : (
              <button type="button" onClick={() => seek(0)} className={primary + ' w-full'}><Play size={16} aria-hidden /> Place limit order</button>
            )}
          </div>
          {started && (
            <div role="status" aria-live={playing ? 'off' : 'polite'} className="mt-auto border-t border-line px-4 py-3 text-sm text-muted">
              <span className="num mr-2 font-mono text-xs font-semibold text-accent">{step}/{last}</span>
              {frame.event}{filledNow > 0 && <> <strong className="text-ink">{filledNow} of yours filled.</strong></>}
            </div>
          )}
        </section>
      </div>

      {complete && <Comparison replay={replay} side={side} quantity={quantity} />}

      {started && (
        <details open={complete || undefined} className="card px-4">
          <summary className="cursor-pointer py-3 text-sm font-semibold">Event log and fills</summary>
          <ol className="divide-y divide-line border-t border-line">
            {replay.frames.slice(0, step + 1).map((entry, i) => {
              const prior = replay.frames[i - 1]
              const newFills = entry.fills.slice(prior?.fills.length ?? 0)
              return (
                <li key={i} className="grid grid-cols-[2ch_minmax(0,1fr)] gap-3 py-2.5 text-sm">
                  <span className="num font-mono text-xs leading-5 text-muted">{i}</span>
                  <div>
                    <p>{entry.event}</p>
                    {newFills.length > 0 && <p className="num mt-1 text-xs font-semibold text-accent">{newFills.map((fill) => `${fill.quantity} × ${money(fill.price)} (${fill.method})`).join(' · ')}</p>}
                  </div>
                </li>
              )
            })}
          </ol>
        </details>
      )}
    </div>
  )
}

function BookHalf({ title, levels, scale, side }: { title: string; levels: Depth[]; scale: number; side: 'bid' | 'ask' }) {
  return (
    <table className="num w-full table-fixed text-xs sm:text-sm">
      <caption className="px-2.5 pt-3 pb-1 text-left text-sm font-semibold sm:px-4">{title}</caption>
      <thead className="text-xs text-muted">
        <tr>
          <th scope="col" className="px-2.5 py-1 text-left font-medium sm:px-4">Price</th>
          <th scope="col" className="px-2.5 py-1 text-right font-medium sm:px-4">Shares</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: 6 }, (_, i) => {
          const level = levels[i]
          return (
            <tr key={level?.price ?? `empty-${i}`} className={level?.yours ? 'bg-accent-soft' : undefined}>
              <td className="px-2.5 py-1.5 font-mono sm:px-4">{level ? money(level.price) : '—'}</td>
              <td className="relative isolate px-2.5 py-1.5 text-right font-mono sm:px-4">
                {level && <span aria-hidden className={`absolute inset-y-1 right-1 -z-10 rounded-sm ${side === 'bid' ? 'bg-accent/15' : 'bg-ink/10'}`} style={{ width: `calc((100% - 0.5rem) * ${level.quantity / scale})` }} />}
                {level?.quantity ?? '—'}
                {!!level?.yours && <span className="ml-1 font-sans text-xs font-semibold text-accent" aria-label={`${level.yours} yours`}>· {level.yours}</span>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Comparison({ replay, side, quantity }: { replay: ReturnType<typeof buildReplay>; side: Side; quantity: number }) {
  const wait = executionStats(replay.frames[replay.frames.length - 1].fills, replay.midpoint, side)
  const now = executionStats(replay.immediate, replay.midpoint, side)
  const outcome = now.cost - wait.cost
  const limitFilled = quantity - replay.remaining
  const Icon = outcome > 0 ? ArrowDown : ArrowUp
  const tone = outcome > 0 ? 'text-up' : outcome < 0 ? 'text-down' : 'text-muted'
  const heading = outcome > 0 ? `Waiting saved ${money(outcome)}` : outcome < 0 ? `Waiting cost ${money(-outcome)} more` : 'Both choices cost the same'

  return (
    <section className="card overflow-hidden" aria-labelledby="replay-result">
      <div className="border-b border-line px-4 py-4 sm:px-5">
        <p className="text-xs font-medium text-muted">Execution review · {quantity} shares</p>
        <h2 id="replay-result" className={`mt-1 flex items-center gap-1.5 text-lg font-semibold ${tone}`}>
          {outcome !== 0 && <Icon size={17} aria-hidden />}{heading}
        </h2>
        <p className="mt-1 text-sm text-muted">{limitFilled} filled at your limit. {replay.remaining} crossed at the deadline.</p>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-line">
        {([['Limit first', wait], ['Market now', now]] as const).map(([label, result]) => (
          <div key={label} className="min-w-0 p-4 sm:px-5">
            <dt className="text-sm font-semibold">{label}</dt>
            <dd className="num mt-1 break-words font-mono text-lg font-semibold">{preciseUsd.format(result.average / 100)}</dd>
            <dd className="num mt-1 text-xs text-muted">Cost vs arrival {result.bps > 0 ? '+' : ''}{result.bps.toFixed(2)} bps</dd>
          </div>
        ))}
      </dl>
      <details className="border-t border-line px-4 sm:px-5">
        <summary className="cursor-pointer py-3 text-sm font-semibold">Immediate market fills</summary>
        <ul className="num flex flex-wrap gap-x-5 gap-y-1 pb-3 font-mono text-xs text-muted">
          {replay.immediate.map((fill) => <li key={fill.price}>{fill.quantity} × {money(fill.price)}</li>)}
        </ul>
      </details>
      <p className="border-t border-line px-4 py-3 text-xs text-muted sm:px-5">Average execution prices use the same {money(replay.midpoint)} arrival midpoint. Negative cost means a better price than that midpoint. Fees are excluded.</p>
    </section>
  )
}
