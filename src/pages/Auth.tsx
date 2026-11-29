import { motion } from 'motion/react'
import { Check, Eye, EyeOff } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { rise, stagger } from '../lib/motion'

const PERKS = [
  '₹10,00,000 + $10,000 virtual money to start',
  'NSE, BSE and US market quotes',
  'Python and JavaScript backtests',
  'Quant Gym drills and source-linked research',
]

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const { user, refresh } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const target = params.get('next')
  const next = target && /^\/app(?:\/|$)/.test(target) ? target : '/app'
  const nextQuery = next === '/app' ? '' : `?next=${encodeURIComponent(next)}`
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const signup = mode === 'signup'
  const justAuthed = useRef(false)

  if (user && !justAuthed.current) return <Navigate to={next} replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      if (signup) await api.signup({ name, email, password })
      else await api.login({ email, password })
      justAuthed.current = true
      await refresh()
      nav(signup && next === '/app' ? '/app?welcome=1' : next, { replace: true })
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Something went wrong. Try again.')
    } finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-[calc(100dvh-3.5rem)] lg:grid-cols-2">
      <section className="hidden flex-col justify-center border-r border-line bg-panel px-12 lg:flex">
        <motion.div variants={stagger(5, 0.07)} initial="hidden" animate="show" className="max-w-md">
          <motion.h2 variants={rise} className="font-display text-4xl font-semibold">Practise trading with virtual money.</motion.h2>
          <ul className="mt-8 space-y-4">
            {PERKS.map((p) => (
              <motion.li key={p} variants={rise} className="flex items-start gap-3">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"><Check size={13} strokeWidth={3} aria-hidden /></span>
                <span>{p}</span>
              </motion.li>
            ))}
          </ul>
        </motion.div>
      </section>

      <section className="flex items-center justify-center px-4 py-12">
        <motion.form onSubmit={submit} variants={stagger(5, 0.06)} initial="hidden" animate="show" className="w-full max-w-sm" noValidate>
          <motion.h1 variants={rise} className="text-2xl font-bold tracking-tight">{signup ? 'Open your free demo account' : 'Welcome back'}</motion.h1>
          <motion.p variants={rise} className="mt-1.5 text-sm text-muted">
            {signup ? 'Create an account to start practising with virtual money.' : 'Log in to your practice account.'}
          </motion.p>

          <motion.div variants={rise} className="mt-7 space-y-4">
            {signup && <Field label="Full name" value={name} onChange={setName} autoComplete="name" />}
            <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
            <label className="block">
              <span className="text-sm font-medium">Password</span>
              <span className="mt-1.5 flex items-center rounded-md border border-line bg-panel focus-within:border-accent">
                <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8}
                  autoComplete={signup ? 'new-password' : 'current-password'} className="w-full bg-transparent px-3 py-2.5 text-sm outline-none" />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="px-3 text-muted hover:text-ink">
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
              {signup && <span className="mt-1 block text-xs text-muted">At least 8 characters.</span>}
            </label>
          </motion.div>

          {err && <motion.p initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: [6, -4, 2, 0] }} className="mt-4 rounded-md bg-down-soft px-3 py-2 text-sm text-down" role="alert">{err}</motion.p>}

          <motion.button variants={rise} whileTap={{ scale: 0.98 }} disabled={busy}
            className="mt-6 w-full rounded-md bg-accent py-3 text-sm font-bold text-on-accent disabled:opacity-60">
            {busy ? 'Please wait...' : signup ? 'Create demo account' : 'Log in'}
          </motion.button>

          <motion.p variants={rise} className="mt-5 text-center text-sm text-muted">
            {signup ? <>Already have an account? <Link to={`/login${nextQuery}`} className="font-semibold text-accent">Log in</Link></>
              : <>New to Monify? <Link to={`/signup${nextQuery}`} className="font-semibold text-accent">Open a free demo account</Link></>}
          </motion.p>
        </motion.form>
      </section>
    </div>
  )
}

function Field({ label, value, onChange, type = 'text', autoComplete }: { label: string; value: string; onChange: (v: string) => void; type?: string; autoComplete?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} required autoComplete={autoComplete}
        className="mt-1.5 w-full rounded-md border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent" />
    </label>
  )
}
