import { useState } from 'react'
import type { NseMove, NseOverview } from '../../lib/api'
import { treemap } from '../../lib/quant'
import { Change, Empty, Note, Sized, Stats } from './ui'

export interface NseFeed { data: NseOverview | null; error: string | null }
type Pick = (symbol: string) => void

const plain = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const ordinal = (n: number) => {
  const tens = n % 100
  return `${n}${tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}
const monthYear = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })

function Waiting({ error }: { error: string | null }) {
  return error
    ? <Empty>{error} Charts and quant panels use a separate feed and still work.</Empty>
    : <Empty busy>Loading NSE market data…</Empty>
}

export function Monitor({ feed, onPick }: { feed: NseFeed; onPick: Pick }) {
  const { data, error } = feed
  if (!data) return <Waiting error={error} />
  const { breadth, valuation, yearly } = data
  const total = breadth ? breadth.advanced + breadth.declined + breadth.unchanged : 0
  const reach = Math.max(0.5, ...data.sectors.map((sector) => Math.abs(sector.changePct)))
  const since = valuation.from ? ` since ${monthYear(valuation.from)}` : ''

  return (
    <div className="desk-body">
      <table className="desk-table">
        <thead><tr><th scope="col">Index</th><th scope="col">Last</th><th scope="col">Change</th></tr></thead>
        <tbody>
          {[...data.indices, ...(data.vix ? [data.vix] : [])].map((item) => (
            <tr key={item.name}><th scope="row">{item.name}</th><td>{plain.format(item.last)}</td><td><Change value={item.changePct} /></td></tr>
          ))}
        </tbody>
      </table>

      {breadth && total > 0 && (
        <section aria-label="Market breadth">
          <div className="desk-row"><span>{plain.format(breadth.advanced)} rose</span><span className="desk-muted">{breadth.unchanged} unchanged</span><span>{plain.format(breadth.declined)} fell</span></div>
          <div className="desk-breadth" aria-hidden>
            <i style={{ flexGrow: breadth.advanced, background: 'var(--up-fill)' }} />
            <i style={{ flexGrow: breadth.unchanged, background: 'var(--neutral-fill)' }} />
            <i style={{ flexGrow: breadth.declined, background: 'var(--down-fill)' }} />
          </div>
        </section>
      )}

      <Stats items={[
        ['Nifty P/E', valuation.pe ? `${valuation.pe.current} (${ordinal(Math.round(valuation.pe.percentile))} pctl)` : '—', `Percentile of daily values${since}`],
        ['Nifty P/B', valuation.pb ? `${valuation.pb.current} (${ordinal(Math.round(valuation.pb.percentile))} pctl)` : '—', `Percentile of daily values${since}`],
        ['VIX percentile', data.vixPercentile === null ? '—' : ordinal(Math.round(data.vixPercentile)), 'India VIX end-of-day level against the past year'],
        ['52-week highs / lows', yearly.highs === null || yearly.lows === null ? '—' : `${yearly.highs} / ${yearly.lows}`],
      ]} />

      {!!data.sectors.length && (
        <section>
          <h3>Sectors today</h3>
          <ul className="desk-bars">
            {data.sectors.map((sector) => (
              <li key={sector.name}>
                <span>{sector.name.replace(/^NIFTY /i, '')}</span>
                <span className="desk-bar" aria-hidden>
                  <i style={{
                    width: `${Math.abs(sector.changePct) / reach * 50}%`,
                    ...(sector.changePct >= 0 ? { left: '50%', background: 'var(--up-fill)' } : { right: '50%', background: 'var(--down-fill)' }),
                  }} />
                </span>
                <Change value={sector.changePct} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="desk-two">
        <Movers title="Nifty 50 gainers" items={data.gainers} onPick={onPick} />
        <Movers title="Nifty 50 losers" items={data.losers} onPick={onPick} />
      </div>
      <Note>
        NSE values run 1 to 3 minutes behind{data.asOf ? `, as of ${data.asOf} IST` : ''}. P/E and P/B percentiles cover daily values{since || ' from NSE'}, which is not a full market cycle.
        {!!data.missing.length && ` Unavailable now: ${data.missing.join(', ')}.`}
      </Note>
    </div>
  )
}

function Movers({ title, items, onPick }: { title: string; items: NseMove[]; onPick: Pick }) {
  if (!items.length) return null
  return (
    <section>
      <h3>{title}</h3>
      <ul className="desk-list">
        {items.map((item) => (
          <li key={item.name}>
            {item.symbol
              ? <button type="button" onClick={() => onPick(`${item.symbol}.NS`)} title={`Load ${item.name}`}>{item.symbol}</button>
              : <span>{item.name}</span>}
            <Change value={item.changePct} />
          </li>
        ))}
      </ul>
    </section>
  )
}

// Diverging scale with a neutral grey middle. Every tile also prints its signed change.
const heat = (change: number) => {
  const size = Math.abs(change)
  if (size < 0.25) return 'var(--heat-0)'
  const step = size < 1 ? 1 : size < 2.5 ? 2 : 3
  return `var(--heat-${change > 0 ? 'up' : 'down'}-${step})`
}

export function TurnoverMap({ feed, onPick }: { feed: NseFeed; onPick: Pick }) {
  const [active, setActive] = useState<string | null>(null)
  const { data, error } = feed
  if (!data) return <Waiting error={error} />
  const { stocks, date } = data.turnover
  if (!stocks.length) return <Empty>NSE has not returned turnover data. The map will fill in when it does.</Empty>
  const total = stocks.reduce((sum, stock) => sum + stock.value, 0)
  const shown = stocks.find((stock) => stock.symbol === active) ?? stocks[0]

  return (
    <div className="desk-fill">
      <p className="desk-readout" aria-live="polite">
        <b>{shown.symbol}</b>
        <span>₹{plain.format(shown.close)}</span>
        <Change value={shown.changePct} />
        <span>₹{plain.format(Math.round(shown.value / 1e7))} Cr traded</span>
        <span className="desk-muted">{(shown.value / total * 100).toFixed(1)}% of these {stocks.length}</span>
      </p>
      <Sized minHeight={200}>
        {(width, height) => treemap(stocks, (stock) => stock.value, width, height).map(({ item, x, y, w, h }) => (
          <button key={item.symbol} type="button" className="desk-tile" onClick={() => onPick(`${item.symbol}.NS`)}
            onPointerEnter={() => setActive(item.symbol)} onFocus={() => setActive(item.symbol)}
            aria-label={`${item.symbol}, ${item.changePct.toFixed(2)} percent, ${Math.round(item.value / 1e7)} crore rupees traded`}
            style={{ left: x + 1, top: y + 1, width: Math.max(0, w - 2), height: Math.max(0, h - 2), background: heat(item.changePct) }}>
            {w > item.symbol.length * 7.4 + 10 && h > 20 && <b>{item.symbol}</b>}
            {w > item.symbol.length * 7.4 + 10 && w > 58 && h > 38 && <span>{item.changePct > 0 ? '+' : item.changePct < 0 ? '−' : ''}{Math.abs(item.changePct).toFixed(2)}%</span>}
          </button>
        ))}
      </Sized>
      <Note>NSE end-of-day data{date ? ` for ${date}` : ''}. Tile size is the value traded; colour is the price change. Ex-date splits and bonuses can look like large falls, so check DES.</Note>
    </div>
  )
}
