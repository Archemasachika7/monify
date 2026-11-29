import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { BookOpen, Briefcase, ChartLine, Code2, Dumbbell, Ellipsis, FileSearch, LayoutGrid, ListOrdered, LogOut, Plug, Moon, RotateCcw, Rocket, SquareTerminal, Sun, Table2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { pct, tone } from '../../lib/money'
import { DUR, EASE } from '../../lib/motion'
import { usePoll } from '../../lib/usePoll'
import { Brand } from '../Brand'
import { SymbolSearch } from './SymbolSearch'
import { toast } from './Toast'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutGrid, end: true },
  { to: '/app/orders', label: 'Orders', icon: ListOrdered },
  { to: '/app/holdings', label: 'Holdings', icon: Briefcase },
  { to: '/app/scripts', label: 'Scripts', icon: Code2 },
  { to: '/app/ipo', label: 'IPO', icon: Rocket },
  { to: '/app/gym', label: 'Gym', icon: Dumbbell },
  { to: '/app/analysis', label: 'Analysis', icon: ChartLine },
  { to: '/app/terminal', label: 'Terminal', icon: Table2 },
  { to: '/app/desk', label: 'Desk', icon: SquareTerminal },
]
const MOBILE_NAV = NAV.filter((item) => ['Dashboard', 'Orders', 'Holdings', 'Gym'].includes(item.label))
const MORE_NAV = [...NAV.filter((item) => !MOBILE_NAV.includes(item)), { to: '/app/gym/research', label: 'HFT research', icon: FileSearch }]

export function RequireAuth() {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="grid min-h-dvh place-items-center text-sm text-muted">Loading your account...</div>
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  return <AppShell />
}

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('theme', theme) } catch { /* ignore */ }
    window.dispatchEvent(new Event('themechange'))
  }, [theme])
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))] as const
}

function AppShell() {
  const loc = useLocation()
  const reduce = useReducedMotion()
  // The Desk fills the screen and has its own navigation.
  if (loc.pathname.replace(/[/]$/, '') === '/app/desk') return <Outlet />
  return (
    <div className="min-h-dvh bg-bg pb-[calc(4rem+env(safe-area-inset-bottom))] text-ink lg:pb-0">
      <a href="#app-content" className="sr-only z-50 rounded bg-panel px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <TopBar />
      {loc.pathname !== "/app" && loc.pathname !== "/app/" && <IndexStrip />}
      <motion.main key={loc.pathname.split('/').slice(0, 3).join('/')}
        id="app-content" tabIndex={-1}
        initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: DUR.standard, ease: EASE } }}
        className="mx-auto max-w-[1280px] px-3 py-4 sm:px-5 sm:py-6">
        <Outlet />
      </motion.main>
      <BottomTabs />
    </div>
  )
}

function TopBar() {
  const { user, logout } = useAuth()
  const [theme, flip] = useTheme()
  const [menu, setMenu] = useState(false)
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const reset = async () => {
    if (!window.confirm('Reset your demo account? All orders and holdings are cleared and cash goes back to ₹10,00,000 + $10,000.')) return
    await api.reset()
    toast.ok('Demo account reset.')
    setMenu(false)
    window.dispatchEvent(new Event('portfolio-changed'))
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-panel">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-3 px-3 sm:gap-5 sm:px-5">
        <Link to="/app" className="flex min-h-11 shrink-0 items-center gap-2">
          <Brand compact />
        </Link>
        <div className="min-w-0 max-w-md flex-1"><SymbolSearch inputId="market-search" /></div>
        <nav className="hidden items-center lg:flex" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="relative rounded-lg px-2 py-1.5 text-sm font-semibold text-muted hover:text-ink">
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="topnav" className="absolute inset-0 rounded-lg bg-accent-soft" transition={{ duration: DUR.standard, ease: EASE }} />}
                  <span className={`relative flex items-center gap-1.5 ${isActive ? 'text-accent' : ''}`}><n.icon size={15} aria-hidden className="hidden xl:block" />{n.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="relative ml-auto" ref={ref}>
          <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Account menu"
            className="grid size-11 place-items-center rounded-full border border-line text-sm font-semibold text-ink hover:bg-sunk">
            {user?.name?.[0]?.toUpperCase() ?? 'U'}
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: DUR.quick }}
                className="absolute right-0 top-11 w-64 overflow-hidden rounded-lg border border-line bg-panel py-1 shadow-[0_10px_30px_rgba(0,0,0,0.10)]">
                <div className="border-b border-line px-4 py-3">
                  <p className="text-sm font-semibold">{user?.name}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                  <p className="mt-2 text-xs text-muted">Practice account · Virtual money</p>
                </div>
                <MenuBtn icon={theme === 'dark' ? Sun : Moon} onClick={flip}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</MenuBtn>
                <MenuBtn icon={Plug} onClick={() => { setMenu(false); navigate('/app/connect') }}>Connect AI</MenuBtn>
                <MenuBtn icon={BookOpen} onClick={() => { window.location.href = '/#how' }}>How Monify works</MenuBtn>
                <MenuBtn icon={RotateCcw} onClick={reset}>Reset demo account</MenuBtn>
                <MenuBtn icon={LogOut} onClick={logout}>Log out</MenuBtn>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  )
}

function MenuBtn({ icon: Icon, onClick, children }: { icon: typeof Sun; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-sunk">
      <Icon size={15} className="text-muted" /> {children}
    </button>
  )
}

function IndexStrip() {
  const { data, error } = usePoll(() => api.indices(), 30_000)
  return (
    <div className="border-b border-line bg-sunk">
      <div className="scroll-thin mx-auto flex max-w-[1280px] gap-6 overflow-x-auto px-3 py-2 text-xs sm:px-5">
        {(data?.indices ?? []).map((i) => (
          <Link key={i.symbol} to={`/app/stock/${encodeURIComponent(i.symbol)}`} className="flex shrink-0 items-center gap-2 hover:underline">
            <span className="font-semibold">{i.label}</span>
            {i.quote ? (
              <>
                <span className="num">{i.quote.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                <span className={`num font-medium ${tone(i.quote.changePct)}`}>{pct(i.quote.changePct)}</span>
              </>
            ) : <span className="text-muted">Unavailable</span>}
          </Link>
        ))}
        {!data && <span className="text-muted">{error ? 'Index quotes unavailable' : 'Loading index quotes…'}</span>}
      </div>
    </div>
  )
}

function BottomTabs() {
  const [open, setOpen] = useState(false)
  const more = useRef<HTMLButtonElement>(null)
  const activePath = useLocation().pathname

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Main" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) { setOpen(false); more.current?.focus() }
    }}>
      {MOBILE_NAV.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) => `flex min-h-12 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? 'text-accent' : 'text-muted'}`}>
          <n.icon size={18} aria-hidden />
          {n.label === 'Dashboard' ? 'Home' : n.label}
        </NavLink>
      ))}
      <button ref={more} type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="more-navigation"
        className={`flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${open || MORE_NAV.some((item) => activePath === item.to || activePath.startsWith(`${item.to}/`)) ? 'text-accent' : 'text-muted'}`}>
        <Ellipsis size={19} aria-hidden /> More
      </button>
      <ul hidden={!open} id="more-navigation" className="absolute right-2 bottom-full mb-2 w-48 rounded-lg border border-line bg-panel p-1">
        {MORE_NAV.map((item) => <li key={item.to}>
          <NavLink to={item.to} onClick={() => setOpen(false)} className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold hover:bg-sunk ${isActive ? 'text-accent' : 'text-ink'}`}>
            <item.icon size={16} aria-hidden /> {item.label}
          </NavLink>
        </li>)}
      </ul>
    </nav>
  )
}
