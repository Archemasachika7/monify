import { motion } from 'motion/react'
import { useState } from 'react'
import { load, newSeed, parseAnswer, rng, save } from '../../lib/gym'
import { rise, stagger } from '../../lib/motion'

// 90% confidence intervals. A well-calibrated person catches about 9 of 10; untrained people usually catch far fewer.
interface F { q: string; unit: string; answer: number }
const FACTS: F[] = [
  { q: 'Height of Mount Everest', unit: 'metres', answer: 8849 },
  { q: 'Year the Bombay Stock Exchange was founded', unit: 'year', answer: 1875 },
  { q: 'Length of the Ganga', unit: 'km', answer: 2525 },
  { q: 'Bones in an adult human body', unit: 'bones', answer: 206 },
  { q: 'Year the first iPhone went on sale', unit: 'year', answer: 2007 },
  { q: 'Average distance from Earth to the Moon', unit: 'km', answer: 384400 },
  { q: 'Speed of sound in air at 20 °C', unit: 'm/s', answer: 343 },
  { q: 'Year the SEBI Act was passed', unit: 'year', answer: 1992 },
  { q: 'Member states of the United Nations', unit: 'countries', answer: 193 },
  { q: 'India’s population in the 2011 census', unit: 'crore', answer: 121 },
  { q: 'Year the Buttonwood Agreement founded what became the NYSE', unit: 'year', answer: 1792 },
  { q: 'Diameter of the Earth', unit: 'km', answer: 12742 },
  { q: 'Keys on a standard piano', unit: 'keys', answer: 88 },
  { q: 'Year the BSE Sensex was first published', unit: 'year', answer: 1986 },
  { q: 'Boiling point of water at sea level', unit: '°F', answer: 212 },
]
const ROUND = 10

function pick(seed: number) {
  const r = rng(seed)
  return [...FACTS].map((f) => ({ f, k: r() })).sort((a, b) => a.k - b.k).slice(0, ROUND).map((x) => x.f)
}

export function Calibration() {
  const [seed, setSeed] = useState(newSeed)
  const qs = pick(seed)
  const [ranges, setRanges] = useState<{ lo: string; hi: string }[]>(() => qs.map(() => ({ lo: '', hi: '' })))
  const [done, setDone] = useState(false)
  const [history, setHistory] = useState<number[]>(() => load('calib.history', []))

  const parsed = ranges.map((r) => ({ lo: parseAnswer(r.lo), hi: parseAnswer(r.hi) }))
  const complete = parsed.every((p) => p.lo != null && p.hi != null && p.lo <= p.hi)
  const hits = qs.filter((f, i) => parsed[i].lo! <= f.answer && f.answer <= parsed[i].hi!).length

  const submit = () => {
    setDone(true)
    const h = [...history, hits].slice(-20); setHistory(h); save('calib.history', h)
  }
  const again = () => { const s = newSeed(); setSeed(s); setRanges(pick(s).map(() => ({ lo: '', hi: '' }))); setDone(false) }
  const setR = (i: number, k: 'lo' | 'hi', v: string) => setRanges((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)))

  const verdict = hits === ROUND ? 'All ten inside. If you were truly 90% sure each time, you would expect to miss about one, so your ranges may be wider than they need to be. Narrow them until you miss one now and then.'
    : hits >= 8 ? 'Well calibrated. Your 90% ranges really did hold about 90% of the time.'
    : hits >= 6 ? 'Somewhat overconfident. Widen your ranges a little.'
    : 'Overconfident, like most people the first time. Your ranges were too narrow; widen them until you truly expect to miss only one in ten.'

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="card p-4">
        <p className="text-sm text-muted">For each question give a low and high number so that you are <b className="text-ink">90% sure</b> the true answer lies between them. Do not look anything up.</p>
        <motion.ol variants={stagger(ROUND, 0.03)} initial="hidden" animate="show" key={seed} className="mt-4 divide-y divide-line">
          {qs.map((f, i) => {
            const p = parsed[i]
            const hit = done && p.lo! <= f.answer && f.answer <= p.hi!
            return (
              <motion.li key={f.q} variants={rise} className="grid items-end gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_110px_110px_110px]">
                <p className="text-sm"><span className="num text-muted">{i + 1}.</span> {f.q} <span className="text-muted">({f.unit})</span></p>
                {(['lo', 'hi'] as const).map((k) => (
                  <label key={k} className="block">
                    <span className="text-xs text-muted">{k === 'lo' ? 'Low' : 'High'}</span>
                    <input value={ranges[i][k]} disabled={done} onChange={(e) => setR(i, k, e.target.value)} inputMode="decimal" autoComplete="off"
                      className="num mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-70" />
                  </label>
                ))}
                <p className="num text-sm" aria-live="polite">
                  {done ? <><span className={`font-semibold ${hit ? 'text-ink' : 'text-muted line-through'}`}>{hit ? 'Inside' : 'Missed'}</span><span className="block text-xs text-muted">{f.answer.toLocaleString('en-IN')}</span></> : null}
                </p>
              </motion.li>
            )
          })}
        </motion.ol>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          {done
            ? <button onClick={again} className="rounded-md bg-accent px-4 py-2 text-sm font-bold text-white">New set of questions</button>
            : <button onClick={submit} disabled={!complete} className="rounded-md bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Score my ranges</button>}
          {!done && !complete && <p className="text-xs text-muted">Fill in every low and high (low must not be above high).</p>}
        </div>
      </section>

      <aside className="space-y-4">
        {done && (
          <motion.div variants={rise} initial="hidden" animate="show" className="card p-4">
            <p className="text-xs text-muted">Inside your range</p>
            <p className="num text-4xl font-bold tracking-tight">{hits} / {ROUND}</p>
            <p className="mt-2 text-sm text-muted">{verdict}</p>
          </motion.div>
        )}
        {history.length > 0 && (
          <div className="card p-4">
            <h2 className="text-sm font-semibold">Past rounds</h2>
            <p className="num mt-2 text-sm">{history.join(' · ')}</p>
            <p className="mt-1 text-xs text-muted">The target is 9 every time.</p>
          </div>
        )}
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">Why firms test this</h2>
          <p className="mt-2 text-muted">A trader who says “90% sure” must be right 90% of the time, or every price and position size built on that confidence is wrong. Calibration is knowing how much you know.</p>
        </div>
      </aside>
    </div>
  )
}
