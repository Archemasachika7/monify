import { useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '../../lib/terminalData'
import { marketOf, parseSymbol, validEventDay } from '../../lib/terminalMath'
import { useAuth } from '../../lib/auth'
import { ErrorLine, Field } from './controls'
import { button, input, primary } from './form'

type Note = { id: string; at: string; day?: string; symbol: string; source: string; thesis: string; invalidation: string }
function readJournal(storageKey: string): Note[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(data) ? data : []
  } catch { return [] }
}

function safeLink(raw: string) {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}

export function ResearchJournal({ initial }: { initial: string }) {
  const { user } = useAuth()
  const storageKey = `monify.terminal.journal.${user?.id ?? 'local'}`
  const [notes, setNotes] = useState(() => readJournal(storageKey))
  const [symbol, setSymbol] = useState(initial || 'RELIANCE.NS')
  const [source, setSource] = useState('')
  const [date, setDate] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [thesis, setThesis] = useState('')
  const [invalidation, setInvalidation] = useState('')
  const [error, setError] = useState('')
  const ticker = parseSymbol(symbol)
  const isIndia = ticker && marketOf(ticker) === 'IN'

  function clearDraft() {
    setEditing(null)
    setSource('')
    setThesis('')
    setInvalidation('')
    setDate('')
  }

  function save(next: Note[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setNotes(next)
      setError('')
      return true
    } catch {
      setError('Your browser could not save this journal.')
      return false
    }
  }

  return (
    <section className="space-y-4">
      <form className="card space-y-3 p-4" onSubmit={(event) => {
        event.preventDefault()
        const link = safeLink(source.trim())
        if (!ticker || !link || !thesis.trim() || !invalidation.trim()) {
          setError('Enter a supported ticker, an HTTPS source, a thesis, and what would disprove it.')
          return
        }
        const day = date.trim()
        if (day && !validEventDay(day)) {
          setError('Use YYYY-MM-DD for the announcement date.')
          return
        }
        const note = { id: editing ?? crypto.randomUUID(), at: new Date().toISOString(), day: day || undefined, symbol: ticker, source: link, thesis: thesis.trim(), invalidation: invalidation.trim() }
        if (save([note, ...readJournal(storageKey).filter((existing) => existing.id !== note.id)])) clearDraft()
      }}>
        <div className="grid gap-3 sm:grid-cols-[160px_1fr_180px]">
          <Field title="Ticker"><input className={input} value={symbol} onChange={(event) => setSymbol(event.target.value)} required /></Field>
          <Field title="Source URL"><input className={input} type="url" value={source} onChange={(event) => setSource(event.target.value)} placeholder="https://…" maxLength={1_000} required /></Field>
          <Field title="Announcement date"><input className={input} placeholder="YYYY-MM-DD" maxLength={10} value={date} onChange={(event) => setDate(event.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          {isIndia ? (
            <>
              <a className="text-accent underline" href="https://www.nseindia.com/companies-listing/corporate-filings-announcements" target="_blank" rel="noreferrer">NSE announcements</a>
              <a className="text-accent underline" href="https://www.bseindia.com/corporates/ann.html" target="_blank" rel="noreferrer">BSE announcements</a>
            </>
          ) : (
            <a className="text-accent underline" href={`https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(ticker ?? '')}`} target="_blank" rel="noreferrer">SEC EDGAR filings</a>
          )}
        </div>
        <Field title="Thesis and evidence"><textarea className={input} rows={2} value={thesis} onChange={(event) => setThesis(event.target.value)} maxLength={1_500} required /></Field>
        <Field title="What would disprove it?"><textarea className={input} rows={2} value={invalidation} onChange={(event) => setInvalidation(event.target.value)} maxLength={1_500} required /></Field>
        <div className="flex flex-wrap gap-2">
          <button className={primary}>{editing ? 'Update research note' : 'Save research note'}</button>
          {editing && <button type="button" className={button} onClick={clearDraft}>Cancel edit</button>}
        </div>
        <ErrorLine error={error} />
      </form>
      <div className="card divide-y divide-line">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <h2 className="font-semibold">Saved notes</h2>
          <button type="button" disabled={!notes.length} className={button} onClick={() => downloadCsv('monify-journal.csv', [
            ['Saved at', 'Announcement date', 'Ticker', 'Source URL', 'Thesis', 'Invalidation'],
            ...notes.map((note) => [note.at, note.day, note.symbol, note.source, note.thesis, note.invalidation]),
          ])}>Export notes</button>
        </div>
        {!notes.length && <p className="p-3 text-sm text-muted">Notes are saved in this browser.</p>}
        {notes.map((note) => (
          <article key={note.id} className="min-w-0 space-y-2 p-4">
            <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{note.symbol}</h3><time dateTime={note.at} className="text-xs text-muted">{new Date(note.at).toLocaleDateString()}</time></div>
            <p className="whitespace-pre-wrap break-words text-sm">{note.thesis}</p>
            <p className="whitespace-pre-wrap break-words text-sm text-muted">Would disprove it · {note.invalidation}</p>
            <div className="flex flex-wrap gap-3 text-sm text-accent">
              {safeLink(note.source) && <a className="underline" href={note.source} target="_blank" rel="noreferrer">Open source</a>}
              <Link className="underline" to={`?tab=event&${new URLSearchParams({ symbol: note.symbol, ...(note.day ? { date: note.day } : {}) })}`}>Measure market reaction</Link>
              <button type="button" className="underline" onClick={() => {
                setEditing(note.id); setSymbol(note.symbol); setDate(note.day ?? '')
                setSource(note.source); setThesis(note.thesis); setInvalidation(note.invalidation); setError('')
              }}>Edit note</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
