import { motion } from 'motion/react'
import { ArrowLeft, ArrowRight, Calculator, CandlestickChart, Coins, FileSearch, FlaskConical, Layers, ListOrdered, Scale, Sigma, SquareDashed, Target } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { rise, stagger } from '../../lib/motion'
import { load } from '../../lib/gym'
import { MathSprint } from '../../components/gym/MathSprint'
import { Puzzles } from '../../components/gym/Puzzles'
import { Calibration } from '../../components/gym/Calibration'
import { MarketMaking } from '../../components/gym/MarketMaking'
import { Kelly } from '../../components/gym/Kelly'
import { Overfit } from '../../components/gym/Overfit'
import { OrderBookReplay } from '../../components/gym/OrderBookReplay'
import { Rotation } from '../../components/gym/Rotation'
import { GapStudy, SwingQuiz } from '../../components/gym/ChartReading'

// Quant Gym: drills for the thinking skills trading firms test for.
const DRILLS = [
  { id: 'order-book', title: 'Order-book replay', trains: 'Queue position, partial fills, execution cost', icon: ListOrdered, el: OrderBookReplay,
    blurb: 'Join the queue in three simulated markets and measure when waiting costs more than crossing the spread.' },
  { id: 'market-making', title: 'Market-making game', trains: 'Fair value, spread, adverse selection', icon: Coins, el: MarketMaking,
    blurb: 'Quote a bid and ask on the sum of three hidden dice while bots trade against you. One of them knows the answer.' },
  { id: 'puzzles', title: 'Probability & EV puzzles', trains: 'Expected value, Bayes, conditional probability', icon: Sigma, el: Puzzles,
    blurb: '16 classic interview questions with worked solutions. Answer in fractions, decimals or percentages.' },
  { id: 'mental-maths', title: 'Mental maths sprint', trains: 'Speed and accuracy under time pressure', icon: Calculator, el: MathSprint,
    blurb: 'Timed arithmetic in the style of trading-firm screening tests. Two-minute sprint or the full eight minutes.' },
  { id: 'calibration', title: 'Calibration test', trains: 'Knowing how sure you really are', icon: Target, el: Calibration,
    blurb: 'Give 90% confidence ranges for ten facts, then see whether you were right nine times out of ten.' },
  { id: 'kelly', title: 'Kelly betting game', trains: 'Position sizing and risk of ruin', icon: Scale, el: Kelly,
    blurb: 'You have a 60/40 edge on a coin. Choose how much to bet and watch over-betting wipe out an edge.' },
  { id: 'overfitting', title: 'Overfitting lab', trains: 'Backtest discipline, multiple testing', icon: FlaskConical, el: Overfit,
    blurb: 'Search 160 trading rules on a random market. The best one looks great, until it meets data it has not seen.' },
  { id: 'rotation', title: 'Portfolio rotation', trains: 'Concentration, turnover, luck across markets', icon: Layers, el: Rotation,
    blurb: 'Hold the top few of 30 made-up stocks, rebalance on a schedule and pay costs. Then run the same rule on 30 markets.' },
  { id: 'swings', title: 'Swing reading', trains: 'Higher highs, lower lows, confirmation delay', icon: CandlestickChart, el: SwingQuiz,
    blurb: 'Label the newest swing on a random chart as a higher or lower high or low, then see every label.' },
  { id: 'gaps', title: 'Gap study', trains: 'Base rates, telling patterns from chance', icon: SquareDashed, el: GapStudy,
    blurb: 'Guess how often three-bar gaps fill, then check the answer on 200 random charts.' },
] as const

function savedPractice() {
  const games = load('mm.stats', { games: 0 }).games
  const puzzles = Object.keys(load('puzzles.status', {})).length
  const mental = Object.values(load<Record<string, number>>('math.best', {}))
  const calibration = load<number[]>('calib.history', [])
  const swingScore = load('swing.score', { right: 0, asked: 0 })
  return {
    'order-book': '',
    'market-making': games ? `${games} ${games === 1 ? 'game' : 'games'} played` : '',
    puzzles: puzzles ? `${puzzles} / 16 attempted` : '',
    'mental-maths': mental.length ? `Best score ${Math.max(...mental)}` : '',
    calibration: calibration.length ? `Last round: ${calibration[calibration.length - 1]} / 10 in range` : '',
    kelly: '',
    overfitting: '',
    rotation: '',
    swings: swingScore.asked ? `${swingScore.right} / ${swingScore.asked} right` : '',
    gaps: '',
  }
}

export function Gym() {
  const { drill } = useParams()
  if (drill) {
    const d = DRILLS.find((x) => x.id === drill)
    if (!d) return <Navigate to="/app/gym" replace />
    const El = d.el
    return (
      <motion.div variants={stagger(2, 0.06)} initial="hidden" animate="show" className="space-y-4">
        <motion.div variants={rise}>
          <Link to="/app/gym" className="flex w-fit items-center gap-1 text-sm font-semibold text-accent"><ArrowLeft size={14} />Quant Gym</Link>
          <h1 className="page-title mt-2">{d.title}</h1>
          <p className="text-sm text-muted">Trains: {d.trains}</p>
        </motion.div>
        <motion.div variants={rise}><El /></motion.div>
      </motion.div>
    )
  }

  const practice = savedPractice()
  return (
    <motion.div variants={stagger(3, 0.05)} initial="hidden" animate="show" className="mx-auto max-w-5xl space-y-6 sm:space-y-8">
      <motion.header variants={rise} className="flex flex-wrap items-end justify-between gap-4 pt-2 sm:pt-4">
        <div><h1 className="page-title">Quant Gym</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">Ten drills for quantitative trading, from interview puzzles to order execution.</p></div>
        <Link to="/app/gym/order-book" className="inline-flex min-h-11 items-center gap-2 rounded-md main-action px-3 text-sm font-semibold">Replay an order book <ArrowRight size={16} aria-hidden /></Link>
      </motion.header>

      <motion.ul variants={rise} className="divide-y divide-line border-y border-line">
        {DRILLS.map((d) => (
          <li key={d.id}>
            <Link to={`/app/gym/${d.id}`} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 py-4 hover:bg-panel sm:items-center sm:gap-4 sm:px-3">
              <d.icon size={21} className="mt-0.5 text-accent" aria-hidden />
              <div className="min-w-0 sm:grid sm:grid-cols-[0.8fr_1.2fr] sm:gap-5">
                <div><h2 className="font-semibold group-hover:underline">{d.title}</h2>
                <p className="mt-0.5 text-xs text-muted">{d.trains}</p></div>
                <div><p className="mt-2 text-sm text-muted sm:mt-0">{d.blurb}</p>
                {practice[d.id] && <p className="mt-1 text-xs font-semibold text-accent">{practice[d.id]}</p>}</div>
              </div>
              <ArrowRight size={16} className="mt-1 shrink-0 text-accent" aria-hidden />
            </Link>
          </li>
        ))}
      </motion.ul>

      <motion.div variants={rise}>
        <Link to="/app/gym/research" className="group flex items-center gap-3 border-b border-line pb-4 hover:bg-panel sm:px-3">
          <FileSearch size={20} className="shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold group-hover:underline">HFT research</span>
            <span className="block text-sm text-muted">Source-linked reports on trading firms.</span>
          </span>
          <ArrowRight size={16} className="shrink-0 text-accent" aria-hidden />
        </Link>
      </motion.div>

      <p className="text-xs text-muted">These exercises draw on publicly described interview formats.</p>
    </motion.div>
  )
}
