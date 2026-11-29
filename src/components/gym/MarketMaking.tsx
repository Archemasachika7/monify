import { motion } from 'motion/react'
import { Dice1, Dice2, Dice3, Dice4, Dice5, Dice6, HelpCircle } from 'lucide-react'
import { useState } from 'react'
import { die, load, newSeed, parseAnswer, rng, save } from '../../lib/gym'
import { tone } from '../../lib/money'
import { rise } from '../../lib/motion'

// "Make me a market": quote a bid and an ask on the sum of three hidden dice.
// One die is revealed per round. Three bots trade against your quotes:
// an insider who knows the sum, a quant who sees one die more than you, and a random trader.
// Teaches fair value, spread, adverse selection and inventory risk.
const ROUNDS = 3
const MAX_WIDTH = 3
const DICE = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6]

type Side = 'buy' | 'sell' | 'pass'
interface Fill { who: string; side: Side; price: number | null }
interface RoundLog { bid: number; ask: number; known: number; fills: Fill[] }

function newGame() {
  const seed = newSeed()
  const r = rng(seed)
  return { seed, dice: [die(r), die(r), die(r)], noise: [r(), r(), r()] }
}
const fair = (dice: number[], known: number) => dice.slice(0, known).reduce((a, b) => a + b, 0) + 3.5 * (3 - known)

export function MarketMaking() {
  const [g, setG] = useState(newGame)
  const [bid, setBid] = useState('')
  const [ask, setAsk] = useState('')
  const [log, setLog] = useState<RoundLog[]>([])
  const [hint, setHint] = useState(false)
  const [stats, setStats] = useState<{ games: number; pnl: number }>(() => load('mm.stats', { games: 0, pnl: 0 }))

  const round = log.length
  const over = round === ROUNDS
  const sum = g.dice.reduce((a, b) => a + b, 0)
  const pos = log.flatMap((l) => l.fills).reduce((p, f) => p + (f.side === 'sell' ? 1 : f.side === 'buy' ? -1 : 0), 0) // bot sells → you buy
  const cash = log.flatMap((l) => l.fills).reduce((c, f) => c + (f.side === 'sell' ? -f.price! : f.side === 'buy' ? f.price! : 0), 0)
  const pnl = cash + pos * sum

  const b = parseAnswer(bid), a = parseAnswer(ask)
  const err = b == null || a == null ? 'Enter a bid and an ask.'
    : a <= b ? 'Your ask must be above your bid.'
    : a - b > MAX_WIDTH ? `Keep the spread at ${MAX_WIDTH} points or less.`
    : b < 3 || a > 18 ? 'The sum is always between 3 and 18.'
    : null

  const quote = () => {
    if (err || over) return
    const known = round
    const bots: [string, (bid: number, ask: number) => Side][] = [
      // knows the true sum
      ['Insider', (bb, aa) => (aa < sum ? 'buy' : bb > sum ? 'sell' : 'pass')],
      // sees one more die than you
      ['Quant', (bb, aa) => { const e = fair(g.dice, known + 1); return aa < e - 0.25 ? 'buy' : bb > e + 0.25 ? 'sell' : 'pass' }],
      // random
      ['Random', () => { const x = g.noise[known]; return x < 0.4 ? 'buy' : x < 0.8 ? 'sell' : 'pass' }],
    ]
    const fills: Fill[] = bots.map(([who, act]) => { const side = act(b!, a!); return { who, side, price: side === 'buy' ? a! : side === 'sell' ? b! : null } })
    const next = [...log, { bid: b!, ask: a!, known, fills }]
    setLog(next)
    if (next.length === ROUNDS) {
      const allFills = next.flatMap((l) => l.fills)
      const p = allFills.reduce((c, f) => c + (f.side === 'sell' ? -f.price! : f.side === 'buy' ? f.price! : 0), 0)
        + allFills.reduce((q, f) => q + (f.side === 'sell' ? 1 : f.side === 'buy' ? -1 : 0), 0) * sum
      const s = { games: stats.games + 1, pnl: stats.pnl + p }; setStats(s); save('mm.stats', s)
    }
  }
  const restart = () => { setG(newGame()); setLog([]); setBid(''); setAsk('') }

  const revealed = over ? 3 : round
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="min-w-0 card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1">
            <p className="text-xs font-semibold text-accent" aria-live="polite">{over ? 'Game complete' : `Round ${round + 1} of ${ROUNDS}`}</p>
            <h2 className="mt-1 font-semibold">Quote a bid and an ask for three dice</h2>
          </div>
          <div className="ml-auto flex gap-2" aria-label={`Dice: ${g.dice.map((d, i) => (i < revealed ? d : 'hidden')).join(', ')}`}>
            {g.dice.map((d, i) => {
              const Icon = DICE[d - 1]
              return i < revealed
                ? <motion.span key={`${g.seed}-${i}`} initial={{ rotate: -90, scale: 0.6, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} transition={{ duration: 0.35 }}><Icon size={34} className="text-ink" /></motion.span>
                : <span key={i} className="grid size-[34px] place-items-center rounded-md border border-dashed border-line text-muted"><HelpCircle size={16} /></span>
            })}
          </div>
        </div>

        {!over ? (
          <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); quote() }}>
            <p className="basis-full text-sm text-muted">Your quote prices one unit worth the dice total at settlement. Each round reveals a die after the bots trade.</p>
            <label className="block w-28"><span className="text-xs text-muted">Your bid (you buy)</span>
              <input value={bid} onChange={(e) => setBid(e.target.value)} inputMode="decimal" autoComplete="off"
                className="num mt-1 min-h-11 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm focus:border-accent" /></label>
            <label className="block w-28"><span className="text-xs text-muted">Your ask (you sell)</span>
              <input value={ask} onChange={(e) => setAsk(e.target.value)} inputMode="decimal" autoComplete="off"
                className="num mt-1 min-h-11 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm focus:border-accent" /></label>
            <button type="submit" disabled={!!err} className="min-h-11 rounded-md bg-accent px-4 text-sm font-bold text-on-accent disabled:opacity-50">Submit quote</button>
            <button type="button" aria-pressed={hint} onClick={() => setHint((h) => !h)} className="min-h-11 rounded-md border border-line px-4 text-sm font-semibold hover:bg-sunk">{hint ? 'Hide' : 'Show'} fair value</button>
            <p className="basis-full text-xs text-muted" aria-live="polite">
              {err ?? `Spread ${(a! - b!).toFixed(2)}. Each bot may trade one unit against you.`}
              {hint && <> · Fair value with what you know: <b className="num text-ink">{fair(g.dice, round).toFixed(2)}</b></>}
            </p>
          </form>
        ) : (
          <motion.div variants={rise} initial="hidden" animate="show" className="mt-5 rounded-md bg-sunk p-4">
            <p className="text-xs text-muted">Final sum {sum}. You ended {pos > 0 ? `long ${pos}` : pos < 0 ? `short ${-pos}` : 'flat'}.</p>
            <p className={`num text-3xl font-bold ${tone(pnl)}`} role="status">{pnl >= 0 ? '+' : ''}{pnl.toFixed(2)} points</p>
            <p className="mt-2 text-sm text-muted">{lesson(log, sum)}</p>
            <button onClick={restart} className="mt-3 min-h-11 rounded-md bg-accent px-4 text-sm font-bold text-on-accent">New game</button>
          </motion.div>
        )}

        {log.length > 0 && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="py-2 font-medium">Round</th><th className="font-medium">Dice seen</th><th className="font-medium">Your quote</th><th className="font-medium">Fair value then</th><th className="font-medium">What the bots did</th></tr></thead>
              <tbody>
                {log.map((l, i) => (
                  <tr key={i} className="border-b border-line last:border-b-0">
                    <td className="num py-2">{i + 1}</td>
                    <td className="num">{l.known}</td>
                    <td className="num">{l.bid} / {l.ask}</td>
                    <td className="num">{fair(g.dice, l.known).toFixed(2)}</td>
                    <td className="text-xs">{l.fills.map((f) => `${f.who} ${f.side === 'buy' ? `bought at ${f.price}` : f.side === 'sell' ? `sold at ${f.price}` : 'passed'}`).join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <aside className="space-y-4">
        <div className="card p-4">
          <h2 className="text-sm font-semibold">Your record</h2>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-xs text-muted">Games</dt><dd className="num text-xl font-bold">{stats.games}</dd></div>
            <div><dt className="text-xs text-muted">Total P&amp;L</dt><dd className={`num text-xl font-bold ${tone(stats.pnl)}`}>{stats.pnl.toFixed(1)}</dd></div>
          </dl>
        </div>
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">How to improve your quote</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-muted">
            <li>Centre your quote on fair value: dice seen plus 3.5 for each hidden die.</li>
            <li>The insider only trades when your quote is wrong. Every fill from them costs you; that is <b className="text-ink">adverse selection</b>.</li>
            <li>Widen when you know little, tighten as dice are revealed.</li>
            <li>Already long? Shade both prices down so the next trade is more likely to be a sale. That is inventory management.</li>
          </ul>
        </div>
      </aside>
    </div>
  )
}

function lesson(log: RoundLog[], sum: number) {
  const insider = log.flatMap((l) => l.fills.filter((f) => f.who === 'Insider' && f.side !== 'pass'))
  const insiderCost = insider.reduce((c, f) => c + (f.side === 'buy' ? sum - f.price! : f.price! - sum), 0)
  if (insider.length === 0) return 'The insider never found a mispriced quote. Your market always contained the true value.'
  return `The insider traded with you ${insider.length} time${insider.length > 1 ? 's' : ''} and took ${insiderCost.toFixed(2)} points. When you trade with someone who knows more, you lose on average.`
}
