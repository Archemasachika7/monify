import { CircleHelp, Columns2, Grid2x2, Maximize2, Minimize2, Pin, PinOff, Square } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import '../../desk.css'
import { Brand } from '../../components/Brand'
import { Monitor, TurnoverMap, type NseFeed } from '../../components/desk/MarketPanels'
import { CorrPanel, OptionPanel, PairPanel, ScenarioPanel, TailPanel, VolPanel } from '../../components/desk/QuantPanels'
import { SymbolAvatar } from '../../components/app/Spark'
import { PriceChart, Snapshot } from '../../components/desk/SecurityPanels'
import { Change, Empty } from '../../components/desk/ui'
import { api, type SearchResult } from '../../lib/api'
import {
  applyPanel, defaultPeer, isPanel, LINKS, PANELS, parseCommand, readWorkspace,
  type LinkCode, type Pane, type Workspace,
} from '../../lib/desk'
import { parseSymbol } from '../../lib/terminalMath'
import { usePoll } from '../../lib/usePoll'

const STORE = 'monify-desk-v1'
const EXAMPLES = ['TCS VOL', 'HDFCBANK ICICIBANK PAIR', 'NIFTY DIST', 'NVDA MC', 'CORR']
const short = (symbol: string) => symbol.replace(/\.(NS|BO)$/, '')
const plain = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })

function stored() {
  try { return localStorage.getItem(STORE) } catch { return null }
}

export function Desk() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [space, setSpace] = useState<Workspace>(() => readWorkspace(stored()))
  const [full, setFull] = useState(false)
  const [message, setMessage] = useState('')
  const [drawMs, setDrawMs] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const help = useRef<HTMLDialogElement>(null)
  const feed: NseFeed = usePoll(() => api.nseOverview(), 60_000)

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(space)) } catch { /* private mode: the desk still works */ }
  }, [space])

  // A ?symbol= link from another page loads that stock once.
  const linked = params.get('symbol')
  useEffect(() => {
    if (!linked) return
    const symbol = parseSymbol(linked)
    if (symbol) setSpace((old) => applyPanel(old, { kind: 'panel', symbol }))
    setParams({}, { replace: true })
  }, [linked, setParams])

  const openLink = useCallback((code: LinkCode, symbol: string) => {
    if (code === 'TRADE') return navigate(`/app/stock/${encodeURIComponent(symbol)}`)
    const query = new URLSearchParams({ tab: LINKS.find((link) => link.code === code)?.tab ?? 'scan' })
    if (code !== 'SCAN' && code !== 'RISK') query.set('symbol', symbol)
    navigate(`/app/terminal?${query}`)
  }, [navigate])

  const run = useCallback((text: string) => {
    const started = performance.now()
    const command = parseCommand(text)
    if (command.kind === 'error') { setMessage(command.message); return false }
    setMessage('')
    if (command.kind === 'help') help.current?.showModal()
    else if (command.kind === 'link') openLink(command.code, command.symbol ?? space.panes[space.focus].symbol)
    else if (command.kind === 'layout') {
      setFull(false)
      setSpace((old) => ({ ...old, layout: command.panes, focus: Math.min(old.focus, command.panes - 1) }))
    } else setSpace((old) => applyPanel(old, command))
    // Two frames later the new screen has been painted. Data may still be loading.
    // Browsers slow background tabs, which would make the reading meaningless.
    if (document.visibilityState === 'visible' && document.hasFocus()) {
      requestAnimationFrame(() => requestAnimationFrame(() => setDrawMs(performance.now() - started)))
    } else setDrawMs(null)
    return true
  }, [openLink, space.focus, space.panes])

  const pick = useCallback((value: string) => {
    const symbol = parseSymbol(value)
    if (symbol) { setMessage(''); setSpace((old) => applyPanel(old, { kind: 'panel', symbol })) }
  }, [])
  const focusPane = (index: number) => setSpace((old) => (old.focus === index ? old : { ...old, focus: index }))
  const editPane = (index: number, change: Partial<Pane>) =>
    setSpace((old) => ({ ...old, focus: index, panes: old.panes.map((pane, i) => (i === index ? { ...pane, ...change } : pane)) }))

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (help.current?.open) return
      const pane = /^Digit([1-4])$/.exec(event.code)
      if (event.altKey && !event.ctrlKey && !event.metaKey && pane) {
        event.preventDefault()
        setSpace((old) => (Number(pane[1]) <= old.layout ? { ...old, focus: Number(pane[1]) - 1 } : old))
        return
      }
      const typing = event.target instanceof HTMLElement && event.target.matches('input, textarea, select')
      if (typing || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === '/') { event.preventDefault(); input.current?.focus() }
      if (event.key === '?') { event.preventDefault(); help.current?.showModal() }
      if (event.key.toLowerCase() === 'f') setFull((value) => !value)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const current = space.panes[space.focus]
  return (
    <div className="desk">
      <header className="desk-top">
        <Link to="/app" className="desk-brand" aria-label="Back to the dashboard"><Brand compact /></Link>
        <CommandLine inputRef={input} onRun={run} message={message} onEdit={() => setMessage('')} context={short(current.symbol)} />
        <div className="desk-choice" role="group" aria-label="Layout">
          {([[1, Square, 'One pane'], [2, Columns2, 'Two panes'], [4, Grid2x2, 'Four panes']] as const).map(([panes, Icon, label]) => (
            <button key={panes} type="button" aria-label={label} title={label} aria-pressed={space.layout === panes} onClick={() => run(`LAYOUT ${panes}`)}><Icon size={16} aria-hidden /></button>
          ))}
        </div>
        <button type="button" className="desk-icon" aria-label="Commands and shortcuts" title="Commands and shortcuts (?)" onClick={() => help.current?.showModal()}><CircleHelp size={18} aria-hidden /></button>
      </header>

      <Tape feed={feed} />
      <div className="desk-main">
        <Watchlist active={current.symbol} onPick={pick} />
        <main className="desk-work">
          <h1 className="sr-only">Trading desk</h1>
          <nav className="desk-tabs" aria-label="Panes">
            {space.panes.slice(0, space.layout).map((pane, i) => (
              <button key={i} type="button" aria-pressed={i === space.focus} onClick={() => focusPane(i)}>{pane.code}</button>
            ))}
          </nav>
          <div className="desk-grid" data-layout={full ? 1 : space.layout}>
            {space.panes.slice(0, space.layout).map((pane, index) => (full && index !== space.focus ? null : (
              <PaneFrame key={index} index={index} pane={pane} focused={index === space.focus} full={full} single={space.layout === 1}
                onFocus={() => focusPane(index)} onEdit={(change) => editPane(index, change)}
                onFull={() => { focusPane(index); setFull((value) => !value) }}>
                <PaneBody pane={pane} feed={feed} onPick={pick} />
              </PaneFrame>
            )))}
          </div>
        </main>
      </div>

      <footer className="desk-status">
        <span>{feed.data ? `NSE ${feed.data.final ? 'closed' : 'data'}${feed.data.asOf ? `, ${feed.data.asOf} IST` : ''}` : feed.error ? 'NSE data off or unavailable' : 'Checking NSE data…'}</span>
        {drawMs !== null && <span className="desk-draw" title="Time from your command to the updated screen. Data may take longer to load.">Screen updated in {Math.round(drawMs)} ms</span>}
        <span className="desk-keys"><kbd>/</kbd> command <kbd>Alt</kbd>+<kbd>1–4</kbd> pane <kbd>F</kbd> expand <kbd>?</kbd> help</span>
        <Clock />
      </footer>
      <Help dialog={help} onRun={(text) => { help.current?.close(); run(text) }} />
    </div>
  )
}

function PaneBody({ pane, feed, onPick }: { pane: Pane; feed: NseFeed; onPick: (symbol: string) => void }) {
  switch (pane.code) {
    case 'MON': return <Monitor feed={feed} onPick={onPick} />
    case 'MAP': return <TurnoverMap feed={feed} onPick={onPick} />
    case 'GP': return <PriceChart symbol={pane.symbol} />
    case 'DES': return <Snapshot symbol={pane.symbol} />
    case 'VOL': return <VolPanel symbol={pane.symbol} />
    case 'DIST': return <TailPanel symbol={pane.symbol} />
    case 'MC': return <ScenarioPanel symbol={pane.symbol} />
    case 'PAIR': return <PairPanel symbol={pane.symbol} peer={pane.peer} />
    case 'CORR': return <CorrPanel symbol={pane.symbol} onPick={onPick} />
    case 'OV': return <OptionPanel symbol={pane.symbol} />
    default: return <Empty>Choose a panel from the menu above.</Empty>
  }
}

function PaneFrame({ index, pane, focused, full, single, onFocus, onEdit, onFull, children }: {
  index: number; pane: Pane; focused: boolean; full: boolean; single: boolean
  onFocus: () => void; onEdit: (change: Partial<Pane>) => void; onFull: () => void; children: ReactNode
}) {
  const meta = PANELS.find((panel) => panel.code === pane.code)!
  const symbol = meta.scope === 'market' ? (pane.code === 'CORR' ? short(pane.symbol) : 'NSE')
    : pane.code === 'PAIR' ? `${short(pane.symbol)} / ${short(pane.peer || defaultPeer(pane.symbol))}` : short(pane.symbol)
  return (
    <section className={`desk-pane${focused ? ' is-focused' : ''}`} aria-label={`Pane ${index + 1}: ${meta.name}, ${symbol}`}
      onPointerDownCapture={onFocus} onFocusCapture={onFocus}>
      <header>
        <select aria-label={`Panel in pane ${index + 1}`} value={pane.code}
          onChange={(event) => { if (isPanel(event.target.value)) onEdit({ code: event.target.value }) }}>
          {PANELS.map((panel) => <option key={panel.code} value={panel.code}>{panel.code}: {panel.name}</option>)}
        </select>
        <h2>{symbol}</h2>
        <button type="button" className="desk-icon" aria-pressed={pane.pinned} onClick={() => onEdit({ pinned: !pane.pinned })}
          aria-label="Pin this stock" title={pane.pinned ? 'Pinned: other panes do not change this stock' : 'Pin this stock'}>
          {pane.pinned ? <PinOff size={15} aria-hidden /> : <Pin size={15} aria-hidden />}
        </button>
        {!single && (
          <button type="button" className="desk-icon desk-expand" onClick={onFull} aria-label={full ? 'Restore layout' : 'Expand pane'} title={full ? 'Restore layout (F)' : 'Expand pane (F)'}>
            {full ? <Minimize2 size={15} aria-hidden /> : <Maximize2 size={15} aria-hidden />}
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

// ── command line ──

interface Suggestion { value: string; title: string; detail: string }

function CommandLine({ inputRef, onRun, message, onEdit, context }: {
  inputRef: RefObject<HTMLInputElement | null>; onRun: (text: string) => boolean
  message: string; onEdit: () => void; context: string
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [found, setFound] = useState<{ query: string; results: SearchResult[] }>({ query: '', results: [] })
  const history = useRef<string[]>([])
  const cursor = useRef(-1)

  const tokens = text.trim().split(/\s+/).filter(Boolean)
  const last = /\s$/.test(text) ? '' : (tokens[tokens.length - 1] ?? '').toUpperCase()
  const query = tokens.length === 1 && last.length >= 2 ? last : ''
  useEffect(() => {
    if (!query) return
    let alive = true
    const timer = setTimeout(() => {
      api.search(query).then(({ results }) => { if (alive) setFound({ query, results }) }).catch(() => { /* codes still work */ })
    }, 180)
    return () => { alive = false; clearTimeout(timer) }
  }, [query])

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!text.trim()) return EXAMPLES.map((value) => ({ value, title: value, detail: 'Example' }))
    const prefix = last ? text.slice(0, text.length - last.length) : text
    const codes = [
      ...PANELS.map((panel) => ({ code: panel.code as string, name: panel.name })),
      ...LINKS.map((link) => ({ code: link.code as string, name: `${link.name} (opens another page)` })),
    ]
      .filter((item) => item.code.startsWith(last) || (last.length > 2 && item.name.toUpperCase().includes(last)))
      .slice(0, last ? 5 : 8)
      .map((item) => ({ value: `${prefix}${item.code}`, title: item.code, detail: item.name }))
    const stocks = query && found.query === query
      ? found.results.filter((result) => parseSymbol(result.symbol)).slice(0, 5).map((result) => ({
          // "US" keeps INFY on the NYSE distinct from INFY on the NSE.
          value: /\.(NS|BO)$/.test(result.symbol) || result.symbol.startsWith('^') ? result.symbol : `${result.symbol} US`,
          title: short(result.symbol), detail: `${result.name}, ${result.exchange}`,
        }))
      : []
    return [...codes, ...stocks]
  }, [text, last, query, found])

  const submit = (value: string) => {
    if (!onRun(value)) return
    const clean = value.trim()
    history.current = [clean, ...history.current.filter((item) => item !== clean)].slice(0, 30)
    cursor.current = -1
    setText('')
    setOpen(false)
    setActive(-1)
  }
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === '/') event.preventDefault() // already here; no ticker contains a slash
    else if (event.key === 'Enter') {
      event.preventDefault()
      submit(open && active >= 0 ? suggestions[active]?.value ?? text : text)
    } else if (event.key === 'Escape') {
      if (open && text) { setOpen(false); setActive(-1) } else event.currentTarget.blur()
    } else if (event.key === 'Tab' && !event.shiftKey && open && text.trim() && suggestions.length) {
      event.preventDefault()
      setText(`${suggestions[Math.max(0, active)].value} `)
      setActive(-1)
    } else if (event.key === 'ArrowUp' && active < 0 && history.current.length) {
      event.preventDefault()
      cursor.current = Math.min(history.current.length - 1, cursor.current + 1)
      setText(history.current[cursor.current])
    } else if (event.key === 'ArrowDown' && cursor.current >= 0 && active < 0) {
      event.preventDefault()
      cursor.current--
      setText(cursor.current >= 0 ? history.current[cursor.current] : '')
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
      event.preventDefault()
      setOpen(true)
      setActive((value) => Math.max(-1, Math.min(suggestions.length - 1, value + (event.key === 'ArrowDown' ? 1 : -1))))
    }
  }
  const expanded = open && suggestions.length > 0 && !message

  return (
    <div className="desk-command">
      <span aria-hidden>{context}</span>
      <input ref={inputRef} value={text} onKeyDown={onKey} placeholder="Type a ticker and a code, such as TCS VOL"
        onChange={(event) => { setText(event.target.value); setOpen(true); setActive(-1); cursor.current = -1; onEdit() }}
        onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1) }}
        role="combobox" aria-label="Command line" aria-expanded={expanded} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? `${id}-${active}` : undefined}
        aria-invalid={!!message} aria-describedby={message ? `${id}-error` : undefined}
        autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={80} />
      <kbd aria-hidden>/</kbd>
      {message && <p id={`${id}-error`} role="alert">{message}</p>}
      <ul id={`${id}-list`} role="listbox" aria-label="Suggestions" hidden={!expanded}>
        {suggestions.map((item, i) => (
          <li key={`${item.value}-${item.detail}`} id={`${id}-${i}`} role="option" aria-selected={i === active}
            onPointerDown={(event) => { event.preventDefault(); submit(item.value) }}>
            <b>{item.title}</b><span>{item.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── surrounding chrome ──

/** Without the NSE feed, show the index quotes used in the rest of the app. */
function AppIndices() {
  const { data, error } = usePoll(() => api.indices(), 30_000)
  if (!data) return <div className="desk-tape">{error ? 'Index quotes are unavailable. They will retry shortly.' : 'Loading index quotes…'}</div>
  return (
    <div className="desk-tape" role="region" aria-label="Market summary" tabIndex={0}>
      {data.indices.map(({ symbol, label, quote }) => (
        <span key={symbol}><b>{label}</b> {quote ? <>{plain.format(quote.price)} <Change value={quote.changePct} /></> : 'Unavailable'}</span>
      ))}
    </div>
  )
}

function Tape({ feed }: { feed: NseFeed }) {
  if (!feed.data) return feed.error ? <AppIndices /> : <div className="desk-tape">Loading indices…</div>
  return (
    <div className="desk-tape" role="region" aria-label="Market summary" tabIndex={0}>
      {[...feed.data.indices, ...(feed.data.vix ? [feed.data.vix] : [])].map((item) => (
        <span key={item.name}><b>{item.name}</b> {plain.format(item.last)} <Change value={item.changePct} /></span>
      ))}
    </div>
  )
}

function Watchlist({ active, onPick }: { active: string; onPick: (symbol: string) => void }) {
  const { data, error } = usePoll(() => api.watchlist(), 20_000)
  return (
    <aside className="desk-watch" aria-label="Watchlist">
      <h2>Watchlist</h2>
      {!data && <p>{error ? 'Your watchlist could not be loaded. It will retry shortly.' : 'Loading…'}</p>}
      {data && !data.items.length && <p>Add stocks from their pages to see them here.</p>}
      <ul>
        {data?.items.map(({ symbol, name, quote }) => (
          <li key={symbol}>
            <button type="button" title={name} aria-pressed={symbol === active} onClick={() => onPick(symbol)}>
              <b><SymbolAvatar symbol={symbol} size={20} /> {short(symbol)}</b>
              <span>{quote ? plain.format(quote.price) : '—'}</span>
              <small><Change value={quote?.changePct ?? null} /></small>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}

const clock = (zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit' })
const ZONES = [{ label: 'Mumbai', format: clock('Asia/Kolkata') }, { label: 'New York', format: clock('America/New_York') }]

function Clock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <span className="desk-clock">{ZONES.map((zone) => <time key={zone.label}>{zone.label} <b>{zone.format.format(now)}</b></time>)}</span>
}

function Help({ dialog, onRun }: { dialog: RefObject<HTMLDialogElement | null>; onRun: (text: string) => void }) {
  return (
    <dialog ref={dialog} className="desk-help" aria-labelledby="desk-help-title" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div>
        <header><h2 id="desk-help-title">Commands</h2><button type="button" onClick={() => dialog.current?.close()}>Close</button></header>
        <p>Type a ticker, a code, or both. Add IN or US when a ticker trades in both markets, as in <kbd>INFY US GP</kbd>. A new ticker updates every pane you have not pinned.</p>
        <h3>Panels</h3>
        <ul>{PANELS.map((panel) => (
          <li key={panel.code}><button type="button" onClick={() => onRun(panel.code)}><b>{panel.code}</b><span>{panel.name}<small>{panel.about}</small></span></button></li>
        ))}</ul>
        <h3>Research tools and paper trading</h3>
        <ul>{LINKS.map((link) => (
          <li key={link.code}><button type="button" onClick={() => onRun(link.code)}><b>{link.code}</b><span>{link.name}</span></button></li>
        ))}</ul>
        <h3>Keyboard</h3>
        <dl>
          <div><dt><kbd>/</kbd></dt><dd>Go to the command line</dd></div>
          <div><dt><kbd>Tab</kbd></dt><dd>Complete a suggestion</dd></div>
          <div><dt><kbd>↑</kbd></dt><dd>Bring back an earlier command</dd></div>
          <div><dt><kbd>Alt</kbd>+<kbd>1–4</kbd></dt><dd>Choose a pane</dd></div>
          <div><dt><kbd>F</kbd></dt><dd>Expand or restore the pane</dd></div>
          <div><dt><kbd>LAYOUT 2</kbd></dt><dd>Show 1, 2 or 4 panes</dd></div>
        </dl>
        <p>For learning only, not investment advice. MON, MAP and DES need the NSE feed, which is off by default.</p>
      </div>
    </dialog>
  )
}
