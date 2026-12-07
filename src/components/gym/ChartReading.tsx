import { useMemo, useState } from 'react'
import { load, newSeed, save } from '../../lib/gym'
import { gapStudy, randomCandles, swingQuestion } from '../../lib/gymLab'
import { gaps, structure } from '../../lib/structure'
import { Candles } from './Candles'

// Two drills on made-up charts, from Market Lab's structure ideas. Swing reading: label the newest confirmed
// swing. Gap study: guess how often three-bar gaps "fill", then see that random charts fill them too.

export function SwingQuiz() {
  const [seed, setSeed] = useState(newSeed)
  const [answer, setAnswer] = useState<string | null>(null)
  const [score, setScore] = useState(() => load('swing.score', { right: 0, asked: 0 }))
  const q = useMemo(() => swingQuestion(seed), [seed])
  const found = useMemo(() => structure(q.bars), [q])
  const choose = (option: string) => {
    if (answer) return
    setAnswer(option)
    const next = { right: score.right + (option === q.answer ? 1 : 0), asked: score.asked + 1 }
    setScore(next)
    save('swing.score', next)
  }
  const marks = answer
    ? found.swings.filter((s) => s.label).map((s) => ({ index: s.index, price: s.price, text: s.label, above: s.high, strong: s.index === q.at }))
    : found.swings.filter((s) => s.label && s.index < q.at).map((s) => ({ index: s.index, price: s.price, text: s.label, above: s.high }))
  const kind = q.high ? 'high' : 'low'

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card p-4">
        <p className="text-sm text-muted">The shaded bar is a <b className="text-ink">swing {kind}</b>: its {kind} beats the two bars on each side. Compare it with the previous swing {kind}. Is it {q.high ? 'a higher high (HH) or a lower high (LH)' : 'a higher low (HL) or a lower low (LL)'}?</p>
        <div className="mt-3">
          <Candles bars={q.bars} highlight={q.at} marks={marks} ariaLabel={`Made-up chart of ${q.bars.length} days with a swing ${kind} marked near the right edge`} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {q.options.map((option) => (
            <button key={option} onClick={() => choose(option)} disabled={!!answer}
              className={`min-h-11 min-w-16 rounded-md border px-4 text-sm font-bold ${answer && option === q.answer ? 'border-up bg-up-soft text-up' : answer === option ? 'border-down bg-down-soft text-down' : 'border-line hover:bg-sunk'}`}>{option}</button>
          ))}
          {answer && <p className="text-sm" role="status">{answer === q.answer ? 'Right.' : `Not quite: it is ${q.answer}.`} All labels are shown now.</p>}
          <button onClick={() => { setSeed(newSeed()); setAnswer(null) }} className="ml-auto rounded-md main-action px-4 py-2 text-sm font-bold">{answer ? 'Next chart' : 'Skip'}</button>
        </div>
      </section>
      <aside className="space-y-4">
        <div className="card p-4"><h2 className="text-sm font-semibold">Your score</h2><p className="num mt-2 text-2xl font-bold">{score.right} / {score.asked}</p></div>
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">Why it matters</h2>
          <p className="mt-2 text-muted">Higher highs and higher lows describe a rising market; lower highs and lower lows a falling one. A swing is only known two bars after it happens, so any rule using it must wait. These charts are random, so the labels describe the past and predict nothing.</p>
        </div>
      </aside>
    </div>
  )
}

const HORIZON = 10

export function GapStudy() {
  const [seed, setSeed] = useState(newSeed)
  const [guess, setGuess] = useState(30)
  const [shown, setShown] = useState(false)
  const study = useMemo(() => gapStudy(seed, 200), [seed])
  const sample = useMemo(() => randomCandles(seed + 1, 80), [seed])
  const boxes = useMemo(() => gaps(sample).map((g) => ({ from: g.index - 2, to: g.filledAt ?? sample.length - 1, top: g.top, bottom: g.bottom, filled: g.state === 'filled' })), [sample])
  const actual = study.rates.find((r) => r.days === HORIZON)!.rate

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card p-4">
        <p className="text-sm text-muted">A <b className="text-ink">three-bar gap</b> is a space between the first bar's range and the third bar's. Traders often say gaps "fill". Shaded boxes below are gaps; grey ones were filled later. The chart is random.</p>
        <div className="mt-3"><Candles bars={sample} boxes={boxes} ariaLabel={`Made-up chart with ${boxes.length} three-bar gaps shaded`} /></div>
        <label className="mt-4 block text-sm">
          On 200 random charts, what share of gaps fill within {HORIZON} days? <b className="num">{guess}%</b>
          <input type="range" min={0} max={100} value={guess} onChange={(e) => setGuess(Number(e.target.value))} disabled={shown} className="mt-2 w-full" />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!shown && <button onClick={() => setShown(true)} className="rounded-md main-action px-4 py-2 text-sm font-bold">Show the answer</button>}
          {shown && <button onClick={() => { setSeed(newSeed()); setShown(false) }} className="rounded-md border border-line px-4 py-2 text-sm font-semibold hover:bg-sunk">New charts</button>}
        </div>
        {shown && (
          <div role="status" className="mt-4 border-t border-line pt-3 text-sm">
            <p>Out of <b className="num">{study.total.toLocaleString('en-IN')}</b> gaps, <b className="num">{Math.round(actual * 100)}%</b> filled within {HORIZON} days. You guessed {guess}%.</p>
            <ul className="num mt-2 flex gap-4 text-xs text-muted">{study.rates.map((r) => <li key={r.days}>{r.days} days: {Math.round(r.rate * 100)}%</li>)}</ul>
          </div>
        )}
      </section>
      <aside className="card h-fit p-4 text-sm">
        <h2 className="font-semibold">The lesson</h2>
        <p className="mt-2 text-muted">Most gaps get filled even when prices are pure chance, because prices wander back and forth. So "gaps tend to fill" is not an edge by itself. To show a pattern matters, compare it with what random data does, then test it on periods you did not look at.</p>
      </aside>
    </div>
  )
}
