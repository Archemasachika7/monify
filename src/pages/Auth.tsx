import { AnimatePresence, motion, useAnimationControls } from 'motion/react'
import { Check, Eye, EyeOff } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { MoneyArrives } from '../components/auth/MoneyArrives'
import { MoneyHand } from '../components/auth/MoneyHand'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'

const PERKS = [
  '₹10,00,000 + $10,000 virtual money to start',
  'NSE, BSE and US market quotes',
  'Python and JavaScript backtests',
  'Quant Gym drills and source-linked research',
]
/** The server gives every new account this much practice money in rupees. See START_CASH in server/trading.ts. */
const START_RUPEES = 1_000_000

type Mode = 'login' | 'signup'
/** "missed" means the email or password was wrong, so the note slips out of reach. */
type Problem = { mode: Mode; title?: string; text: string; missed: boolean }

function explain(error: unknown, mode: Mode): Problem {
  if (!(error instanceof ApiError)) return { mode, text: 'Something went wrong. Try again.', missed: false }
  if (mode === 'login' && error.status === 401) return { mode, title: 'Money’s waiting for you. Try again, bro.', text: error.message, missed: true }
  // Trying again now would fail, so do not suggest it.
  if (error.status === 429) return { mode, title: 'Take a breather, bro.', text: error.message, missed: false }
  return { mode, text: error.message, missed: false }
}

// The card turns over like a note. Sign up turns it one way, and Log in turns it back.
const TURN = {
  hidden: (way: number) => ({ rotateY: way * 88, opacity: 0.4 }),
  show: { rotateY: 0, opacity: 1, transition: { duration: 0.36, ease: [0.23, 1, 0.32, 1] as const } },
  gone: (way: number) => ({ rotateY: way * -88, opacity: 0.4, transition: { duration: 0.18, ease: [0.5, 0, 0.75, 0] as const } }),
}

export function AuthPage({ mode }: { mode: Mode }) {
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
  const [problem, setProblem] = useState<Problem | null>(null)
  const [tries, setTries] = useState(0)
  const [busy, setBusy] = useState(false)
  /** Set after a successful login or sign-up, while the notes land. */
  const [arrived, setArrived] = useState<{ signup: boolean; cash: number | null } | null>(null)
  const signup = mode === 'signup'
  const justAuthed = useRef(false)
  const passwordInput = useRef<HTMLInputElement>(null)
  const card = useAnimationControls()
  const way = signup ? 1 : -1
  // An error from one form should not appear on the other.
  const shown = problem?.mode === mode ? problem : null

  if (user && !justAuthed.current) return <Navigate to={next} replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || arrived) return
    setProblem(null)
    setBusy(true)
    try {
      if (signup) await api.signup({ name, email, password })
      else await api.login({ email, password })
      justAuthed.current = true
      await refresh()
      setPassword('')
      setArrived({ signup, cash: signup ? START_RUPEES : null })
      // Someone logging in sees their real balance. If it does not load in time, the scene works without it.
      if (!signup) void api.portfolio().then(({ funds }) => {
        const rupees = funds.find((fund) => fund.currency === 'INR')
        if (rupees) setArrived({ signup, cash: Number(rupees.cash) })
      }).catch(() => {})
    } catch (error) {
      const found = explain(error, mode)
      setProblem(found)
      setTries((n) => n + 1)
      void card.start({ x: [0, -11, 9, -6, 4, 0], transition: { duration: 0.42, ease: 'easeOut' } })
      if (found.missed) {
        passwordInput.current?.focus()
        passwordInput.current?.select()
      }
    } finally { setBusy(false) }
  }
  const enter = () => nav(arrived?.signup && next === '/app' ? '/app?welcome=1' : next, { replace: true })

  return (
    <main id="main-content" tabIndex={-1} className="auth-page" data-mode={mode}>
      <section className="auth-stage" aria-label="About KellyOS">
        <div>
          <div className="auth-line">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={mode} initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.23, 1, 0.32, 1] } }}
              exit={{ opacity: 0, y: -18, transition: { duration: 0.2 } }}>{signup ? 'Start on paper.' : 'Paper hands welcome.'}</motion.p>
          </AnimatePresence>
          </div>
          <ul>
            {PERKS.map((perk) => <li key={perk}><Check size={17} strokeWidth={3} aria-hidden /> {perk}</li>)}
          </ul>
        </div>
        <MoneyHand key={shown?.missed ? tries : 'waiting'} missed={!!shown?.missed} />
      </section>

      <section className="auth-desk">
        {/* This stays still while the card turns, so keyboard users keep their place. */}
        <nav className="auth-switch" aria-label="Log in or sign up">
          {(['login', 'signup'] as const).map((item) => (
            <Link key={item} to={`/${item}${nextQuery}`} replace aria-current={mode === item ? 'page' : undefined}>
              {mode === item && <motion.span layoutId="auth-switch" className="auth-switch-on" transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }} />}
              <span>{item === 'login' ? 'Log in' : 'Sign up'}</span>
            </Link>
          ))}
        </nav>

        <motion.div animate={card} className="auth-turn">
          <AnimatePresence mode="wait" initial={false} custom={way}>
            <motion.form key={mode} custom={way} variants={TURN} initial="hidden" animate="show" exit="gone" onSubmit={submit} className="auth-card" noValidate>
              <h1>{signup ? 'Open your free demo account' : 'Welcome back'}</h1>
              <p className="auth-intro">{signup ? 'Create an account to start practising with virtual money.' : 'Log in to your practice account.'}</p>

              <div className="mt-6 space-y-4">
                {signup && <Field label="Full name" value={name} onChange={setName} autoComplete="name" />}
                <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
                <label className="block">
                  <span className="text-sm font-semibold">Password</span>
                  <span className="auth-input mt-1.5 flex items-center">
                    <input ref={passwordInput} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8}
                      aria-invalid={shown?.missed || undefined} aria-describedby={shown ? 'auth-problem' : undefined}
                      autoComplete={signup ? 'new-password' : 'current-password'} className="w-full min-w-0 bg-transparent px-3 py-3 outline-none" />
                    <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="grid size-11 shrink-0 place-items-center text-muted hover:text-ink">
                      {show ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </span>
                  {signup && <span className="mt-1 block text-xs text-muted">At least 8 characters.</span>}
                </label>
              </div>

              {shown && (
                <motion.div key={tries} id="auth-problem" role="alert" className="auth-problem"
                  initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}>
                  {shown.title && <strong>{shown.title}</strong>}
                  <span>{shown.text}</span>
                </motion.div>
              )}

              <button disabled={busy} className="auth-submit">
                {busy ? 'Checking…' : signup ? 'Create demo account' : 'Log in'}
              </button>
            </motion.form>
          </AnimatePresence>
        </motion.div>
      </section>

      {arrived && <MoneyArrives signup={arrived.signup} cash={arrived.cash} onDone={enter} />}
    </main>
  )
}

function Field({ label, value, onChange, type = 'text', autoComplete }: { label: string; value: string; onChange: (v: string) => void; type?: string; autoComplete?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} required autoComplete={autoComplete}
        className="auth-input mt-1.5 w-full px-3 py-3 outline-none" />
    </label>
  )
}
