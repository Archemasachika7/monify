import { Check, Copy, KeyRound } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { SetupGuide } from '../../components/connect/SetupGuide'
import { ErrorLine, Field } from '../../components/terminal/controls'
import { button, input, primary } from '../../components/terminal/form'
import { api, type ApiToken, type TokenScope } from '../../lib/api'

const SCOPES: { id: TokenScope; name: string; detail: string }[] = [
  { id: 'read', name: 'View and research', detail: 'Quotes, research, and your demo portfolio, orders and watchlist. Viewing your portfolio or orders can also fill open demo orders. Always included.' },
  { id: 'watchlist', name: 'Edit your watchlist', detail: 'Add and remove stocks.' },
  { id: 'paper', name: 'Place demo orders', detail: 'Buy, sell and cancel orders using virtual money only.' },
]
const date = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

export function Connect() {
  const [mode, setMode] = useState<'off' | 'read' | 'paper' | null>(null)
  const [tokens, setTokens] = useState<ApiToken[]>([])
  const [created, setCreated] = useState<string | null>(null) // kept in memory only
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      const data = await api.tokens()
      setMode(data.mcp)
      setTokens(data.tokens)
      setError('')
    } catch (e) { setError(message(e)) }
  }, [])
  useEffect(() => { void load() }, [load])

  const revoke = async (token: ApiToken) => {
    if (!window.confirm(`Revoke "${token.name}"? Apps using this token will stop working immediately.`)) return
    try {
      await api.revokeToken(token.id)
      setCreated(null)
      await load()
    } catch (e) { setError(message(e)) }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">Connect your AI</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Create a token so an AI app or your terminal can use Monify. What they read is sent to that app, and may be sent to its AI provider. Monify cannot place real trades or move real money.
        </p>
      </header>
      <ErrorLine error={error} />
      {!mode && (error
        ? <button type="button" className={button} onClick={() => void load()}>Try again</button>
        : <p className="text-sm text-muted" role="status">Loading…</p>)}
      {mode === 'off' && <p className="card p-4 text-sm">AI connections are turned off on this server. You can still revoke any tokens below.</p>}

      {mode && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {mode !== 'off' && (created
            ? <NewToken token={created} onDone={() => setCreated(null)} />
            : <TokenForm paper={mode === 'paper'} onCreated={(token) => { setCreated(token); void load() }} />)}
          <section className="card p-4 sm:p-5" aria-labelledby="your-tokens">
            <h2 id="your-tokens" className="font-semibold">Your tokens</h2>
            {!tokens.length && <p className="mt-2 text-sm text-muted">You have no active tokens.</p>}
            <ul className="mt-2 divide-y divide-line">
              {tokens.map((token) => (
                <li key={token.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{token.name} <span className="num font-normal text-muted">ending {token.hint}</span></p>
                    <p className="mt-0.5 text-xs text-muted">{token.scopes.map((scope) => SCOPES.find((item) => item.id === scope)?.name).filter(Boolean).join(', ')}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {token.last_used_at ? `Last used ${date(token.last_used_at)}` : 'Never used'}. Expires {date(token.expires_at)}.
                    </p>
                  </div>
                  <button type="button" className={`${button} shrink-0 text-down`} onClick={() => void revoke(token)} aria-label={`Revoke ${token.name}`}>Revoke</button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {mode && mode !== 'off' && (
        <section className="card p-4 sm:p-5" aria-labelledby="setup">
          <h2 id="setup" className="mb-3 font-semibold">Set up your app</h2>
          <SetupGuide origin={window.location.origin} />
        </section>
      )}
    </div>
  )
}

function TokenForm({ paper, onCreated }: { paper: boolean; onCreated: (token: string) => void }) {
  const [name, setName] = useState('')
  const [days, setDays] = useState(30)
  const [scopes, setScopes] = useState<TokenScope[]>(['read'])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try { onCreated((await api.createToken({ name, days, scopes })).token) }
    catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }
  const toggle = (scope: TokenScope) =>
    setScopes((old) => (old.includes(scope) ? old.filter((item) => item !== scope) : [...old, scope]))

  return (
    <form className="card space-y-4 p-4 sm:p-5" onSubmit={submit}>
      <h2 className="font-semibold">Create a token</h2>
      <Field title="Name">
        <input className={input} value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required placeholder="Codex on my laptop" autoComplete="off" />
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Permissions</legend>
        {SCOPES.filter((scope) => paper || scope.id !== 'paper').map((scope) => (
          <label key={scope.id} className="flex min-h-11 items-start gap-3 py-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-accent" checked={scopes.includes(scope.id)} disabled={scope.id === 'read'} onChange={() => toggle(scope.id)} />
            <span><span className="font-medium">{scope.name}</span><span className="block text-xs text-muted">{scope.detail}</span></span>
          </label>
        ))}
      </fieldset>
      <Field title="Expires after">
        <select className={input} value={days} onChange={(event) => setDays(Number(event.target.value))}>
          {[7, 30, 90].map((value) => <option key={value} value={value}>{value} days</option>)}
        </select>
      </Field>
      <ErrorLine error={error} />
      <button className={primary} disabled={busy || !name.trim()}><KeyRound size={16} aria-hidden /> {busy ? 'Creating…' : 'Create token'}</button>
    </form>
  )
}

function NewToken({ token, onDone }: { token: string; onDone: () => void }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(token)
      setState('copied')
    } catch { setState('failed') }
  }
  return (
    <section className="card space-y-3 border-warn p-4 sm:p-5" aria-labelledby="new-token">
      <h2 id="new-token" className="font-semibold">Copy your token now</h2>
      <p className="text-sm text-muted">You will not be able to see it again. Anyone with this token can use the permissions you chose, so do not paste it into a chat or save it in a project file.</p>
      <code className="block break-all rounded-md bg-sunk p-3 font-mono text-sm" data-testid="new-token">{token}</code>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} onClick={copy}>
          {state === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{state === 'copied' ? 'Copied' : 'Copy token'}
        </button>
        <button type="button" className={button} onClick={onDone}>Done</button>
      </div>
      {state === 'failed' && <p className="text-sm text-warn" role="alert">Copying was blocked. Select the token and copy it yourself.</p>}
    </section>
  )
}
