import { Link, useSearchParams } from 'react-router-dom'
import { Scanner } from '../../components/terminal/Scanner'
import { Compare } from '../../components/terminal/Compare'
import { Risk } from '../../components/terminal/Risk'
import { StrategyLab } from '../../components/terminal/StrategyLab'
import { ResearchJournal } from '../../components/terminal/ResearchJournal'
import { EventStudy } from '../../components/terminal/EventStudy'
import { parseSymbol } from '../../lib/terminalMath'

const VIEWS = [
  { id: 'scan', label: 'Screener', description: 'Rank a watchlist by returns, volatility, turnover, and breakouts.' },
  { id: 'compare', label: 'Compare', description: 'Compare two assets on common market dates and measure correlation, beta, and tracking error.' },
  { id: 'risk', label: 'Portfolio risk', description: 'Measure how a sample allocation or your paper holdings behaved through past market moves.' },
  { id: 'lab', label: 'Strategy lab', description: 'Test a rule family on data that came after its training window and measure the effect of costs.' },
  { id: 'journal', label: 'Filings & notes', description: 'Open exchange disclosures and record the evidence behind a thesis.' },
  { id: 'event', label: 'Event study', description: 'Measure a stock’s price reaction to an announcement versus a benchmark.' },
] as const

export function Terminal() {
  const [params] = useSearchParams()
  const view = VIEWS.find((item) => item.id === params.get('tab')) ?? VIEWS[0]
  const symbol = parseSymbol(params.get('symbol') ?? '') ?? ''
  const currency = params.get('currency') === 'USD' ? 'USD' : 'INR'
  const day = params.get('date') ?? ''

  return (
    <div className="space-y-4">
      <header>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">Research terminal</h1>
      </header>
      <nav aria-label="Research tools" className="flex flex-wrap gap-1 border-b border-line">
        {VIEWS.map((item) => {
          const query = new URLSearchParams({ tab: item.id })
          if (symbol) query.set('symbol', symbol)
          if (currency === 'USD') query.set('currency', currency)
          if (day) query.set('date', day)
          return (
            <Link key={item.id} to={`?${query}`} aria-current={view.id === item.id ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold ${view.id === item.id ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink'}`}>
              {item.label}
            </Link>
          )
        })}
      </nav>
      <p className="text-sm text-muted">{view.description}</p>
      <div hidden={view.id !== 'scan'}><Scanner initial={symbol} /></div>
      {view.id === 'compare' && <Compare key={symbol} initial={symbol} />}
      {view.id === 'risk' && <Risk key={currency} initialCurrency={currency} />}
      {view.id === 'lab' && <StrategyLab key={symbol} initial={symbol} />}
      {view.id === 'journal' && <ResearchJournal key={symbol} initial={symbol} />}
      {view.id === 'event' && <EventStudy key={`${symbol}:${day}`} initial={symbol} initialDay={day} />}
    </div>
  )
}
