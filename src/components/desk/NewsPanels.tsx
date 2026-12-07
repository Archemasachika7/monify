// NEWS (recent headlines for one stock) and ASK (an AI helper that explains the chart and news).
// Both are off until the server owner sets keys; see .env.example. Neither ever gives advice.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError, type AssistantReply, type NewsReply } from '../../lib/api'
import { Empty, Note } from './ui'

const when = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function NewsPanel({ symbol }: { symbol: string }) {
  const [state, setState] = useState<{ symbol: string; reply?: NewsReply; error?: string; off?: boolean } | null>(null)
  useEffect(() => {
    let live = true
    api.news(symbol)
      .then((reply) => live && setState({ symbol, reply }))
      .catch((e: Error) => live && setState({ symbol, error: e.message, off: e instanceof ApiError && e.status === 503 }))
    return () => { live = false }
  }, [symbol])

  if (!state || state.symbol !== symbol) return <Empty busy>Loading headlines for {symbol}…</Empty>
  if (state.off) return <Empty>News is off on this server. The owner can turn it on with a news service key (see .env.example).</Empty>
  if (state.error) return <Empty>{state.error}</Empty>
  const { items, note, provider } = state.reply!
  return (
    <div className="desk-fill">
      {items.length ? (
        <ul className="desk-news">
          {items.map((item) => (
            <li key={item.url}>
              <a href={item.url} target="_blank" rel="noopener noreferrer nofollow">{item.title}</a>
              <span className="desk-muted">{item.source} · {when.format(new Date(item.at))}</span>
            </li>
          ))}
        </ul>
      ) : <Empty>{note ?? `No recent headlines for ${symbol}.`}</Empty>}
      <Note>Headlines come from {provider === 'finnhub' ? 'Finnhub' : 'Marketaux'} and outside publishers. They are reports, not checked facts, and not advice.</Note>
    </div>
  )
}

interface Turn { question: string; reply?: AssistantReply; error?: string }

export function AskPanel({ symbol }: { symbol: string }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [off, setOff] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { setTurns([]) }, [symbol])
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [turns])

  async function send(event: FormEvent) {
    event.preventDefault()
    const q = question.trim()
    if (!q || busy) return
    setBusy(true)
    setQuestion('')
    setTurns((list) => [...list, { question: q }])
    const done = (patch: Partial<Turn>) => setTurns((list) => list.map((turn, i) => (i === list.length - 1 ? { ...turn, ...patch } : turn)))
    try { done({ reply: await api.ask(symbol, q) }) } catch (e) {
      if (e instanceof ApiError && e.status === 503) setOff(true)
      done({ error: (e as Error).message })
    } finally { setBusy(false) }
  }

  if (off) return <Empty>The AI helper is off on this server. The owner can turn it on with an OpenAI-compatible API key (see .env.example).</Empty>
  return (
    <div className="desk-fill desk-ask">
      {turns.length === 0 && (
        <Note>Ask about {symbol}: what moved it, what a headline means, or what a term like ATR is. The helper only sees public prices and headlines, never your account. It will not tell you what to buy or sell.</Note>
      )}
      {turns.map((turn, i) => (
        <div key={i} className="desk-ask-turn">
          <p className="desk-ask-q">{turn.question}</p>
          {turn.reply ? (
            <>
              <p className="desk-ask-a">{turn.reply.answer}</p>
              <p className="desk-note">{turn.reply.footer}</p>
            </>
          ) : turn.error ? <p className="desk-note" role="alert">{turn.error}</p> : <p className="desk-muted" role="status">Thinking…</p>}
        </div>
      ))}
      <div ref={end} />
      <form className="desk-ask-form" onSubmit={send}>
        <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} placeholder={`Ask about ${symbol}`} aria-label={`Ask a question about ${symbol}`} disabled={busy} />
        <button type="submit" disabled={busy || !question.trim()}>Ask</button>
      </form>
    </div>
  )
}
