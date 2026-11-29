import { ArrowLeft, Download, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { SymbolSearch } from '../../components/app/SymbolSearch'
import { api, type Bar } from '../../lib/api'
import { fmt, pct, ticker, tone } from '../../lib/money'
import { barsCsv, readSignals, replaySignals } from '../../lib/pythonBacktest'
import { PRACTICE_SYMBOL, practiceCandles } from '../../lib/practiceSample'

const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-line px-3 text-sm font-semibold hover:bg-sunk disabled:opacity-50'

export function PythonLab() {
  const [symbol, setSymbol] = useState(PRACTICE_SYMBOL)
  const [dataset, setDataset] = useState<{ bars: Bar[]; symbol: string; currency: string; sample: boolean }>()
  const [report, setReport] = useState<ReturnType<typeof replaySignals>>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0)
  const file = useRef<HTMLInputElement>(null)

  async function load(sample: boolean) {
    const id = ++request.current
    const selected = sample ? PRACTICE_SYMBOL : symbol
    setBusy(true)
    setError('')
    setDataset(undefined)
    setReport(undefined)
    try {
      const history = sample ? await practiceCandles() : (await api.chart(selected, '1Y')).bars
      const bars = history.filter((bar) => Number.isFinite(bar.time) && bar.open > 0 && bar.close > 0)
        .sort((a, b) => a.time - b.time)
        .filter((bar, i, ordered) => i === 0 || bar.time !== ordered[i - 1].time)
      if (bars.length < 2) throw new Error('This symbol has too few candles. Try another stock or load the practice dataset.')
      if (request.current === id) {
        setSymbol(selected)
        setDataset({ bars, symbol: selected, currency: /\.(NS|BO)$/.test(selected) ? 'INR' : 'USD', sample })
      }
    } catch (err) {
      if (request.current === id) setError(`${(err as Error).message} You can load the practice dataset below.`)
    } finally {
      if (request.current === id) setBusy(false)
    }
  }

  async function importSignals(selected: File) {
    if (!dataset) return
    const id = ++request.current
    setError('')
    setReport(undefined)
    try {
      if (selected.size > 128_000) throw new Error('Choose a signals CSV smaller than 128 KB.')
      const signals = readSignals(await selected.text(), dataset.bars)
      const result = replaySignals(dataset.bars, signals, dataset.currency === 'INR' ? 1_000_000 : 10_000, dataset.currency)
      if (request.current === id) setReport(result)
    } catch (err) {
      if (request.current === id) setError((err as Error).message)
    }
  }

  const csvName = dataset ? `${dataset.symbol.replace(/[^a-zA-Z0-9.-]/g, '')}-candles.csv` : 'candles.csv'

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="pt-2 sm:pt-4">
        <Link to="/app/scripts" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent"><ArrowLeft size={16} /> Strategy scripts</Link>
        <h1 className="font-display text-4xl font-semibold sm:text-5xl">Python backtest</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">Run your Python script or notebook on your machine, then import its signals to see how the strategy would have performed with virtual money.</p>
      </header>

      <ol className="divide-y divide-line border-y border-line">
        <li className="py-5 sm:py-6">
          <h2 className="font-semibold">1. Download market candles</h2>
          <div className="mt-3 max-w-md"><SymbolSearch onPick={(result) => {
            if (result.type !== 'EQUITY' && result.type !== 'ETF') {
              setError('Choose a stock or ETF to backtest share orders.')
              return
            }
            request.current++
            setBusy(false)
            setSymbol(result.symbol)
            setDataset(undefined)
            setReport(undefined)
            setError('')
          }} /></div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className={action} disabled={busy} onClick={() => void load(false)}>Load {ticker(symbol)} candles</button>
            <button className={action} disabled={busy} onClick={() => void load(true)}>Load practice dataset</button>
          </div>
          {busy && <p className="mt-3 text-sm text-muted" role="status">Loading daily candles…</p>}
          {!dataset && error && <p role="alert" className="mt-3 text-sm font-medium">{error}</p>}
          {dataset && <div className="mt-3 flex flex-wrap items-center gap-3">
            <a className={action} href={`data:text/csv;charset=utf-8,${encodeURIComponent(barsCsv(dataset.bars))}`} download={csvName}><Download size={16} /> Download candles</a>
            <p className="text-sm text-muted">{dataset.bars.length} daily candles · {ticker(dataset.symbol)} · {dataset.sample ? 'Practice snapshot' : 'Yahoo Finance history'}</p>
          </div>}
        </li>
        <li className="py-5 sm:py-6">
          <h2 className="font-semibold">2. Run your strategy</h2>
          <p className="mt-2 text-sm text-muted">Use your own script, or download the moving-average example and run this command alongside the candles CSV.</p>
          <a href="/python/monify_strategy.py" download className={`${action} mt-3`}><Download size={16} /> Download Python starter</a>
          <pre className="mt-3 overflow-auto rounded-md bg-sunk p-3 font-mono text-xs"><code>python monify_strategy.py {csvName} signals.csv</code></pre>
        </li>
        <li className="py-5 sm:py-6">
          <h2 className="font-semibold">3. Replay the signals</h2>
          <p className="mt-2 text-sm text-muted">Use <code>time,side,quantity</code> as the header. Each signal uses the downloaded candle’s Unix timestamp and fills at the next candle’s open. The replay uses simplified costs, available cash, and whole shares.</p>
          <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(event) => {
            const selected = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (selected) void importSignals(selected)
          }} />
          <button className={`${action} mt-3`} disabled={!dataset} onClick={() => file.current?.click()}><Upload size={16} /> Import signals CSV</button>
          {dataset && error && <p role="alert" className="mt-3 text-sm font-medium">{error}</p>}
        </li>
      </ol>

      {dataset && report && <section aria-label="Backtest results" className="card p-4 sm:p-5">
        <h2 className="font-semibold">Backtest results</h2>
        <dl aria-live="polite" className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div><dt className="text-muted">Ending value</dt><dd className="num font-bold">{fmt(report.value, dataset.currency)}</dd></div>
          <div><dt className="text-muted">Return</dt><dd className={`num font-bold ${tone(report.returnPct)}`}>{pct(report.returnPct)}</dd></div>
          <div><dt className="text-muted">Max drawdown</dt><dd className="num font-bold">{report.drawdown.toFixed(2)}%</dd></div>
          <div><dt className="text-muted">Filled / skipped</dt><dd className="num font-bold">{report.fills.length} / {report.skipped}</dd></div>
        </dl>
        {report.fills.length > 0 && <div className="mt-4 max-h-72 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-muted"><th scope="col">Fill date</th><th scope="col">Side</th><th scope="col">Shares</th><th scope="col" className="text-right">Price</th></tr></thead>
            <tbody>{report.fills.map((fill) => <tr key={fill.time} className="num border-t border-line">
              <td className="py-2">{new Date(fill.time * 1000).toISOString().slice(0, 10)}</td><td>{fill.side}</td><td>{fill.quantity}</td><td className="text-right">{fmt(fill.price, dataset.currency)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        {report.fills.length === 0 && <p className="mt-4 text-sm text-muted">No signals produced a simulated fill.</p>}
      </section>}
    </div>
  )
}
