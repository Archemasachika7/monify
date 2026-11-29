import { Link, NavLink, useLocation } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { Brand } from './Brand'

function readTheme(): 'light' | 'dark' {
  try {
    const t = localStorage.getItem('theme')
    if (t === 'light' || t === 'dark') return t
  } catch { /* storage blocked */ }
  return 'light'
}

// Top bar for public pages (landing, login, signup).
export function Nav() {
  const { user } = useAuth()
  const [theme, setTheme] = useState(readTheme)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.dispatchEvent(new Event('themechange'))
  }, [theme])
  const flip = () => {
    const t = theme === 'dark' ? 'light' : 'dark'
    setTheme(t)
    try { localStorage.setItem('theme', t) } catch { /* ignore */ }
  }

  const home = useLocation().pathname === '/'
  const primary = home ? 'bg-white text-market-night hover:bg-market-paper' : 'bg-ink text-bg hover:opacity-85'

  return (
    <header className={home ? 'fixed inset-x-0 top-0 z-30 border-b border-white/15 bg-market-night text-white' : 'sticky top-0 z-20 border-b border-line bg-panel'}>
      {home && <a href="#main-content" className="sr-only z-50 rounded bg-panel px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>}
      <nav aria-label="Site" className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 sm:gap-8 sm:px-5">
        <Link to="/" className="flex min-h-11 shrink-0 items-center gap-2">
          <Brand />
        </Link>
        <div className={`hidden gap-5 text-sm font-medium md:flex ${home ? 'text-market-mist' : 'text-muted'}`}>
          <a href="/#features" className="hover:underline">Features</a>
          <a href="/#how" className="hover:underline">How it works</a>
          <a href="/#scripts" className="hover:underline">Backtests</a>
          <a href="/#gym" className="hover:underline">Quant Gym</a>
          <a href="/#get" className="hover:underline">Get the app</a>
        </div>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <button onClick={flip} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className={`grid size-11 place-items-center rounded-md ${home ? 'text-market-mist hover:bg-white/10' : 'text-muted hover:bg-sunk hover:text-ink'}`}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          {user ? (
            <Link to="/app" className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold ${primary}`}>Open app</Link>
          ) : (
            <>
              <NavLink to="/login" className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium hover:underline sm:px-3">Log in</NavLink>
              <Link to="/signup" className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold ${primary}`}>Sign up<span className="hidden sm:inline">&nbsp;free</span></Link>
            </>
          )}
        </div>
      </nav>
    </header>
  )
}
