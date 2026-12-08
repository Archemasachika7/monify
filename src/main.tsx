import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import './index.css'
import './workspace.css'
import { AuthProvider } from './lib/auth'
import { Loading } from './components/Loading'
import { Nav } from './components/Nav'
import { Landing } from './pages/Landing'
import { AuthPage } from './pages/Auth'
import { Callback } from './pages/Callback'
import { ErrorPage, NotFound } from './pages/NotFound'
import { RequireAuth } from './components/app/AppShell'
import { Toaster } from './components/app/Toast'

// Heavier screens load on demand.
const Home = lazy(() => import('./pages/app/Home').then((m) => ({ default: m.Home })))
const Stock = lazy(() => import('./pages/app/Stock').then((m) => ({ default: m.Stock })))
const Orders = lazy(() => import('./pages/app/Orders').then((m) => ({ default: m.Orders })))
const Holdings = lazy(() => import('./pages/app/Holdings').then((m) => ({ default: m.Holdings })))
const Scripts = lazy(() => import('./pages/app/Scripts').then((m) => ({ default: m.Scripts })))
const PythonLab = lazy(() => import('./pages/app/PythonLab').then((m) => ({ default: m.PythonLab })))
const Ipo = lazy(() => import('./pages/app/Ipo').then((m) => ({ default: m.Ipo })))
const Gym = lazy(() => import('./pages/app/Gym').then((m) => ({ default: m.Gym })))
const Research = lazy(() => import('./pages/app/Research').then((m) => ({ default: m.Research })))
const Analysis = lazy(() => import('./pages/app/Analysis').then((m) => ({ default: m.Analysis })))
const Terminal = lazy(() => import('./pages/app/Terminal').then((m) => ({ default: m.Terminal })))
const Desk = lazy(() => import('./pages/app/Desk').then((m) => ({ default: m.Desk })))
const Connect = lazy(() => import('./pages/app/Connect').then((m) => ({ default: m.Connect })))
const Vault = lazy(() => import('./pages/app/Vault').then((m) => ({ default: m.Vault })))
const Feed = lazy(() => import('./pages/app/Feed').then((m) => ({ default: m.Feed })))
const AdminReports = lazy(() => import('./pages/app/AdminReports').then((m) => ({ default: m.AdminReports })))
const Profile = lazy(() => import('./pages/app/Profile').then((m) => ({ default: m.Profile })))

// Apply the saved theme before React paints.
try { document.documentElement.dataset.theme = localStorage.getItem('theme') === 'dark' ? 'dark' : 'light' } catch { /* ignore */ }

function Public() {
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <Nav />
      <Outlet />
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BrowserRouter>
          <ErrorPage>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route element={<Public />}>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<AuthPage mode="login" />} />
                <Route path="/signup" element={<AuthPage mode="signup" />} />
                <Route path="/callback" element={<Callback />} />
              </Route>
              <Route path="/app" element={<RequireAuth />}>
                <Route index element={<Home />} />
                <Route path="stock/:symbol" element={<Stock />} />
                <Route path="orders" element={<Orders />} />
                <Route path="holdings" element={<Holdings />} />
                <Route path="scripts" element={<Scripts />} />
                <Route path="scripts/python" element={<PythonLab />} />
                <Route path="ipo" element={<Ipo />} />
                <Route path="gym" element={<Gym />} />
                <Route path="gym/research" element={<Research />} />
                <Route path="gym/:drill" element={<Gym />} />
                <Route path="analysis" element={<Analysis />} />
                <Route path="terminal" element={<Terminal />} />
                <Route path="desk" element={<Desk />} />
                <Route path="connect" element={<Connect />} />
                <Route path="vault" element={<Vault />} />
                <Route path="profile" element={<Profile />} />
                <Route path="feed" element={<Feed />} />
                <Route path="admin/reports" element={<AdminReports />} />
                <Route path="*" element={<NotFound />} />
              </Route>
              <Route path="/dashboard" element={<RequireAuth />}>
                <Route index element={<Analysis />} />
              </Route>
              <Route element={<Public />}><Route path="*" element={<NotFound />} /></Route>
            </Routes>
          </Suspense>
          </ErrorPage>
          <Toaster />
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  </StrictMode>,
)
