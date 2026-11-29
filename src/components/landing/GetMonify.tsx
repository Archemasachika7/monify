import { Download, Globe, Laptop, Monitor, Smartphone, TabletSmartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { detectDevice, latestRelease, releaseRepo, type Device, type Installer, type Release } from '../../lib/releases'
import { SetupGuide } from '../connect/SetupGuide'

const REPO = releaseRepo(import.meta.env.VITE_RELEASE_REPO)

const DEVICES: { id: Exclude<Device, 'other'>; name: string; icon: typeof Monitor; file?: string; installer?: Installer; steps: string }[] = [
  { id: 'windows', name: 'Windows', icon: Monitor, installer: 'windows', file: '.exe', steps: 'In Chrome or Edge, choose the install icon in the address bar, or look for Install in the browser menu.' },
  { id: 'android', name: 'Android', icon: Smartphone, installer: 'android', file: '.apk', steps: 'In Chrome, open the menu and choose Add to Home screen, then Install.' },
  { id: 'mac', name: 'Mac', icon: Laptop, installer: 'mac', file: '.dmg', steps: 'In Safari on macOS Sonoma or later, choose File, then Add to Dock. In Chrome or Edge, use the install icon in the address bar.' },
  { id: 'ios', name: 'iPhone and iPad', icon: TabletSmartphone, steps: 'In Safari, tap Share, then Add to Home Screen.' },
]

interface InstallEvent extends Event { prompt: () => Promise<unknown> }

/** Chrome and Edge offer this event when the site can be installed. Other browsers need the written steps. */
function useInstall() {
  const [event, setEvent] = useState<InstallEvent | null>(null)
  useEffect(() => {
    const offer = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent) }
    const done = () => setEvent(null)
    window.addEventListener('beforeinstallprompt', offer)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('appinstalled', done)
    }
  }, [])
  // The browser allows each offer to be used only once.
  return event && (async () => { setEvent(null); await event.prompt().catch(() => {}) })
}

export function GetMonify({ signedIn }: { signedIn: boolean }) {
  const [device] = useState<Device>(() => detectDevice(navigator.userAgent, navigator.maxTouchPoints))
  const [release, setRelease] = useState<Release | null>(null)
  const [mcp, setMcp] = useState<'loading' | 'off' | 'read' | 'paper' | 'error'>('loading')
  const install = useInstall()

  useEffect(() => {
    let alive = true
    api.setup().then((setup) => { if (alive) setMcp(setup.mcp) }).catch(() => { if (alive) setMcp('error') })
    // If GitHub cannot be reached, people can still install the web app.
    if (REPO) latestRelease(REPO).then((found) => { if (alive) setRelease(found) }).catch(() => {})
    return () => { alive = false }
  }, [])

  const enabled = mcp === 'read' || mcp === 'paper'
  const rows = [...DEVICES].sort((a, b) => Number(b.id === device) - Number(a.id === device))
  return (
    <>
      <section id="get" className="grid scroll-mt-20 gap-6 border-b border-line py-14 md:grid-cols-[0.9fr_1.1fr] md:gap-12 sm:py-20">
        <div>
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">Get Monify on your device</h2>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
            Add Monify to your device from your browser. It opens in its own window and needs an internet connection.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {install && (
              <button type="button" onClick={install} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent/90">
                <Download size={16} aria-hidden /> Install Monify
              </button>
            )}
            <Link to={signedIn ? '/app' : '/signup'} className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line px-4 text-sm font-semibold hover:bg-sunk">
              <Globe size={16} aria-hidden /> Use it in your browser
            </Link>
          </div>
        </div>
        <ul className="divide-y divide-line border-y border-line">
          {rows.map(({ id, name, icon: Icon, installer, file, steps }) => {
            const found = installer && release?.files[installer]
            return (
              <li key={id} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3 py-4">
                <Icon size={21} className="mt-0.5 text-accent" aria-hidden />
                <div>
                  <h3 className="font-semibold">{name}{id === device && <span className="ml-2 text-xs font-medium text-accent">This device</span>}</h3>
                  {found && (
                    <a href={found.url} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent/90">
                      <Download size={16} aria-hidden /> Download for {name} ({file}{found.mb > 0 ? `, ${found.mb} MB` : ''})
                    </a>
                  )}
                  <p className="mt-1 text-sm leading-relaxed text-muted">{found ? `Version ${release?.tag}. Or install from your browser: ` : ''}{steps}</p>
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section id="connect" className="grid scroll-mt-20 gap-6 border-b border-line py-14 md:grid-cols-[0.9fr_1.1fr] md:gap-12 sm:py-20">
        <div>
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">Use Monify with your AI</h2>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
            Connect a compatible AI app or use your terminal, including over SSH. You choose what each token can do, and can revoke it anytime.
          </p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
            {mcp === 'paper' && 'You can also allow demo orders, which use virtual money. '}Monify cannot place real trades or move real money.
          </p>
          {enabled && (
            <Link to={signedIn ? '/app/connect' : '/login?next=%2Fapp%2Fconnect'} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-accent hover:underline">
              {signedIn ? 'Create a token' : 'Log in to create a token'}
            </Link>
          )}
        </div>
        {enabled ? <SetupGuide origin={window.location.origin} /> : (
          <p className="self-start border-y border-line py-5 text-sm leading-relaxed text-muted" role="status">
            {mcp === 'loading' ? 'Checking whether AI connections are available…'
              : mcp === 'off' ? 'AI connections are turned off on this site.'
                : 'Could not check AI connections. Refresh the page to try again.'}
          </p>
        )}
      </section>
    </>
  )
}
