import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useState } from 'react'
import { closeTo, load, parseAnswer, save } from '../../lib/gym'
import { rise } from '../../lib/motion'

// Classic interview-style probability and expected-value questions. Answers accept fractions, decimals or %.
interface P { id: string; topic: string; q: string; answer: number; shown: string; why: string }
const PUZZLES: P[] = [
  { id: 'die-ev', topic: 'Expected value', q: 'You roll a fair six-sided die and win ₹ equal to the face. What is the game worth on average?', answer: 3.5, shown: '3.5',
    why: 'Each face has probability 1/6: (1+2+3+4+5+6)/6 = 21/6 = 3.5. Expected value is the probability-weighted average of outcomes.' },
  { id: 'reroll', topic: 'Optimal stopping', q: 'Same game, but after the first roll you may re-roll once and must keep the second result. Playing optimally, what is the game worth?', answer: 4.25, shown: '4.25',
    why: 'Re-roll only if the first roll is below what a re-roll is worth (3.5). Keep 4, 5, 6: (4+5+6)/6 = 2.5. Re-roll 1, 2, 3: (3/6) × 3.5 = 1.75. Total 4.25.' },
  { id: 'first-head', topic: 'Expected waiting time', q: 'How many fair-coin flips do you expect to need to get the first heads?', answer: 2, shown: '2',
    why: 'A waiting time with success chance p has expectation 1/p. With p = 1/2 that is 2.' },
  { id: 'hh', topic: 'Markov chains', q: 'How many fair-coin flips do you expect to need to see two heads in a row?', answer: 6, shown: '6',
    why: 'Let E be the expected flips from scratch and F after one head. E = 1 + ½F + ½E, F = 1 + ½·0 + ½E. Solving gives E = 6.' },
  { id: 'boys', topic: 'Conditional probability', q: 'A family has two children and at least one is a boy. What is the probability both are boys?', answer: 1 / 3, shown: '1/3',
    why: 'Equally likely families: BB, BG, GB, GG. "At least one boy" removes GG, leaving three, of which one is BB.' },
  { id: 'test', topic: 'Bayes’ rule', q: 'A disease affects 1% of people. A test catches 99% of cases but also flags 5% of healthy people. You test positive. What is the chance you have it?', answer: 1 / 6, shown: '1/6 ≈ 16.7%',
    why: 'Out of 10,000 people: 100 sick, 99 test positive. 9,900 healthy, 495 test positive. P(sick | positive) = 99 / (99 + 495) = 1/6. Base rates dominate.' },
  { id: 'monty', topic: 'Conditional probability', q: 'Three doors, one prize. You pick a door; the host, who knows, opens an empty one of the other two. If you switch, what is your chance of winning?', answer: 2 / 3, shown: '2/3',
    why: 'Your first pick is right 1/3 of the time. The other 2/3 of the time the host’s choice is forced and switching wins.' },
  { id: 'box', topic: 'Conditional probability', q: 'Three cards: red/red, red/black, black/black. One is drawn at random and shows red. What is the chance the other side is red?', answer: 2 / 3, shown: '2/3',
    why: 'Count red faces, not cards: there are three, and two of them belong to the red/red card.' },
  { id: 'max2', topic: 'Distributions', q: 'You roll two dice and keep the higher one. What is its expected value?', answer: 161 / 36, shown: '161/36 ≈ 4.47',
    why: 'P(max = k) = (2k − 1)/36. Sum k(2k − 1)/36 over k = 1..6 = 161/36.' },
  { id: 'prod', topic: 'Independence', q: 'What is the expected product of two independent fair dice?', answer: 12.25, shown: '12.25',
    why: 'For independent variables E[XY] = E[X]·E[Y] = 3.5 × 3.5.' },
  { id: 'five-heads', topic: 'Combinatorics', q: 'You flip a fair coin 10 times. What is the probability of exactly 5 heads?', answer: 252 / 1024, shown: '252/1024 ≈ 24.6%',
    why: 'C(10,5) = 252 equally likely arrangements out of 2^10 = 1024.' },
  { id: 'coupon', topic: 'Linearity of expectation', q: 'How many rolls of a die do you expect to need before you have seen all six faces?', answer: 14.7, shown: '14.7',
    why: 'After seeing k faces, a new one comes with chance (6 − k)/6, so it takes 6/(6 − k) rolls on average. 6(1 + 1/2 + … + 1/6) = 14.7.' },
  { id: 'ace', topic: 'Symmetry', q: 'You deal cards from a shuffled deck until the first ace. How many cards do you expect to deal, including the ace?', answer: 10.6, shown: '10.6',
    why: 'The 4 aces split the 48 other cards into 5 equal-on-average gaps of 48/5 = 9.6. Add the ace itself: 10.6.' },
  { id: 'triangle', topic: 'Geometric probability', q: 'A stick is broken at two uniformly random points. What is the chance the three pieces form a triangle?', answer: 0.25, shown: '1/4',
    why: 'They form a triangle when no piece is longer than half the stick. In the unit square of break points, that region has area 1/4.' },
  { id: 'birthday', topic: 'Complements', q: 'What is the smallest group size for which two people sharing a birthday is more likely than not? (365 days, ignore leap years)', answer: 23, shown: '23',
    why: 'P(all different) = 365/365 × 364/365 × … first drops below 1/2 at 23 people. Easier to compute the complement.' },
  { id: 'kelly', topic: 'Bet sizing', q: 'A bet pays even money and you win it 55% of the time. What fraction of your bankroll does the Kelly criterion bet each time?', answer: 0.1, shown: '10%',
    why: 'For even-money bets Kelly is p − q = 0.55 − 0.45 = 0.10. Bet more and long-run growth falls; bet double and it is roughly zero.' },
]

type Status = Record<string, 'right' | 'wrong'>

export function Puzzles() {
  const [i, setI] = useState(0)
  const [val, setVal] = useState('')
  const [status, setStatus] = useState<Status>(() => load('puzzles.status', {}))
  const [reveal, setReveal] = useState(false)
  const p = PUZZLES[i]
  const solved = Object.values(status).filter((s) => s === 'right').length

  const go = (d: number) => { setI((x) => (x + d + PUZZLES.length) % PUZZLES.length); setVal(''); setReveal(false) }
  const check = () => {
    const n = parseAnswer(val)
    if (n == null) return
    const ok = closeTo(n, p.answer)
    // a puzzle once solved stays solved
    const next: Status = { ...status, [p.id]: status[p.id] === 'right' || ok ? 'right' : 'wrong' }
    setStatus(next); save('puzzles.status', next); setReveal(true)
  }
  const last = reveal ? (closeTo(parseAnswer(val) ?? NaN, p.answer) ? 'right' : 'wrong') : null

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="card p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted">{p.topic} · {i + 1} of {PUZZLES.length}</p>
          <div className="flex gap-1">
            <button onClick={() => go(-1)} aria-label="Previous puzzle" className="rounded-md border border-line p-1.5 hover:bg-sunk"><ChevronLeft size={15} /></button>
            <button onClick={() => go(1)} aria-label="Next puzzle" className="rounded-md border border-line p-1.5 hover:bg-sunk"><ChevronRight size={15} /></button>
          </div>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={p.id} variants={rise} initial="hidden" animate="show" exit="gone">
            <p className="mt-4 text-lg font-semibold">{p.q}</p>
            <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); check() }}>
              <label className="block w-48">
                <span className="text-xs text-muted">Your answer (1/3, 0.33 or 33%)</span>
                <input value={val} onChange={(e) => { setVal(e.target.value); setReveal(false) }} inputMode="decimal" autoComplete="off"
                  className="num mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent" />
              </label>
              <button type="submit" disabled={parseAnswer(val) == null} className="rounded-md bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Check</button>
              <button type="button" onClick={() => setReveal(true)} className="rounded-md border border-line px-4 py-2 text-sm font-semibold hover:bg-sunk">Show solution</button>
            </form>
            {reveal && (
              <motion.div variants={rise} initial="hidden" animate="show" className="mt-5 rounded-md bg-sunk p-4 text-sm">
                {last && (
                  <p className={`mb-2 flex items-center gap-1.5 font-semibold ${last === 'right' ? 'text-up' : 'text-down'}`}>
                    {last === 'right' ? <Check size={15} /> : <X size={15} />}{last === 'right' ? 'Correct' : 'Not quite'}
                  </p>
                )}
                <p><span className="text-muted">Answer:</span> <b className="num">{p.shown}</b></p>
                <p className="mt-2 text-muted">{p.why}</p>
                <button onClick={() => go(1)} className="mt-3 text-sm font-semibold text-accent">Next puzzle</button>
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      </section>

      <aside className="card p-4">
        <h2 className="text-sm font-semibold">Progress</h2>
        <p className="num mt-1 text-xl font-bold">{solved} / {PUZZLES.length} solved</p>
        <ol className="mt-3 grid grid-cols-8 gap-1.5">
          {PUZZLES.map((x, k) => (
            <li key={x.id}>
              <button onClick={() => { setI(k); setVal(''); setReveal(false) }} aria-label={`Puzzle ${k + 1}: ${x.topic}`} aria-current={k === i}
                className={`num grid size-7 place-items-center rounded text-xs font-semibold ${k === i ? 'ring-2 ring-accent' : ''} ${status[x.id] === 'right' ? 'bg-accent text-white' : status[x.id] === 'wrong' ? 'bg-sunk text-ink' : 'bg-sunk text-muted'}`}>
                {k + 1}
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-muted">Interviewers care more about how you get there than the number. Say your reasoning out loud as you work.</p>
      </aside>
    </div>
  )
}
