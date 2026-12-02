import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Archive } from 'lucide-react'
import { BookOpen, Briefcase, ChartLine, Code2, Dumbbell, Ellipsis, FileSearch, LayoutGrid, ListOrdered, LogOut, Plug, Moon, RotateCcw, Rocket, SquareTerminal, Sun, Table2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { pct, tone } from '../../lib/money'
import { DUR, EASE } from '../../lib/motion'
import { usePoll } from '../../lib/usePoll'
import { Brand } from '../Brand'
import { SymbolSearch } from './SymbolSearch'
import { toast } from './Toast'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutGrid },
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
const MORE_NAV = [...NAV.filter((item) => !MOBILE_NAV.includes(item)), { to: '/app/gym/research', label: 'HFT research', icon: FileSearch }, { to: '/app/vault', label: 'Personal vault', icon: Archive }]

const pick = (...labels: string[]) => labels.map((label) => [...NAV, ...MORE_NAV].find((item) => item.label === label)!)
const SIDE_NAV = [
  { title: 'Trade', items: pick('Dashboard', 'Orders', 'Holdings', 'Desk') },
  { title: 'Research', items: pick('Analysis', 'Terminal', 'HFT research', 'IPO') },
  { title: 'Build and practise', items: pick('Scripts', 'Gym', 'Personal vault') },
]
// HFT research is inside the Gym's address, so the longest match wins and only one link is marked.
const currentLink = (path: string) => {
  const here = path.replace(/[/]+$/, '')
  return SIDE_NAV.flatMap((group) => group.items)
    .filter(({ to }) => here === to || (to !== '/app' && here.startsWith(`${to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to
}

export function RequireAuth() {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="grid min-h-dvh place-items-center text-sm text-muted">Loading your account...</div>
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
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
    <div className="app-shell">
      <a href="#app-content" className="sr-only z-50 rounded bg-panel px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <SideNav />
      <div className="min-w-0">
      <TopBar />
      {loc.pathname !== "/app" && loc.pathname !== "/app/" && <IndexStrip />}
      <motion.main key={loc.pathname.split('/').slice(0, 3).join('/')}
        id="app-content" tabIndex={-1}
        initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: DUR.standard, ease: EASE } }}
        className="mx-auto max-w-[1280px] px-3 py-4 sm:px-5 sm:py-6">
        <Outlet />
      </motion.main>
      </div>
      <BottomTabs />
    </div>
  )
}

function SideNav() {
  const current = currentLink(useLocation().pathname)
  return (
    <aside className="app-side">
      <Link to="/app" className="brand-link mb-2 flex min-h-12 items-center gap-2" aria-label="Monify dashboard"><Brand compact="always" /></Link>
      <nav aria-label="Main">
        {SIDE_NAV.map((group) => (
          <div key={group.title} className="app-side-links">
            <h2>{group.title}</h2>
            {group.items.map((item) => (
              <Link key={item.to} to={item.to} aria-current={current === item.to ? 'page' : undefined}>
                {current === item.to && <motion.span layoutId="side-nav" layoutDependency={current} className="app-side-on" transition={{ duration: DUR.standard, ease: EASE }} />}
                <item.icon size={18} aria-hidden />
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </aside>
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
        <Link to="/app" className="flex min-h-11 shrink-0 items-center gap-2 lg:hidden">
          <Brand compact />
        </Link>
        <div className="min-w-0 max-w-xl flex-1"><SymbolSearch inputId="market-search" /></div>
        <p className="ml-auto hidden text-sm text-muted md:block">Practice account, virtual money</p>
        <div className="relative ml-auto md:ml-0" ref={ref}>
          <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Account menu"
            className="grid size-11 place-items-center rounded-full border border-note-line bg-note text-sm font-semibold text-note-ink transition-colors hover:border-note-ink">
            {user?.name?.[0]?.toUpperCase() ?? 'U'}
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: DUR.quick }}
                className="absolute right-0 top-11 mt-1.5 w-64 overflow-hidden rounded-lg border border-line bg-panel py-1 shadow-[0_10px_30px_rgba(20,25,18,0.18)]">
                <div className="border-b border-line px-4 py-3">
                  <p className="text-sm font-semibold">{user?.name}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                  <p className="mt-2 text-xs text-muted">Practice account · Virtual money</p>
                </div>
                <MenuBtn icon={theme === 'dark' ? Sun : Moon} onClick={flip}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</MenuBtn>
                <MenuBtn icon={Plug} onClick={() => { setMenu(false); navigate('/app/connect') }}>Connect AI</MenuBtn>
                <MenuBtn icon={Archive} onClick={() => { setMenu(false); navigate('/app/vault') }}>Personal vault</MenuBtn>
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
    <button onClick={onClick} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors hover:bg-sunk">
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
  const current = currentLink(useLocation().pathname)

  return (
    <nav className="app-tabs fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Main" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) { setOpen(false); more.current?.focus() }
    }}>
      {MOBILE_NAV.map((n) => (
        <Link key={n.to} to={n.to} aria-current={current === n.to ? 'page' : undefined} data-on={current === n.to}
          onClick={() => setOpen(false)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold">
          <n.icon size={19} aria-hidden />
          {n.label === 'Dashboard' ? 'Home' : n.label}
        </Link>
      ))}
      <button ref={more} type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="more-navigation"
        data-on={open || MORE_NAV.some((item) => item.to === current)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold">
        <Ellipsis size={19} aria-hidden /> More
      </button>
      <ul hidden={!open} id="more-navigation" className="absolute right-2 bottom-full mb-2 w-48 rounded-lg border border-line bg-panel p-1">
        {MORE_NAV.map((item) => <li key={item.to}>
          <Link to={item.to} onClick={() => setOpen(false)} aria-current={current === item.to ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-ink hover:bg-sunk ${current === item.to ? 'bg-sunk' : ''}`}>
            <item.icon size={16} aria-hidden /> {item.label}
          </Link>
        </li>)}
      </ul>
    </nav>
  )
}
