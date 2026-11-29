import { Check, Copy, Download, Globe, KeyRound, Laptop, Monitor, Plug, Puzzle, Smartphone, SquareTerminal, TabletSmartphone } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, type Setup } from '../../lib/api'
import { detectDevice, latestRelease, releaseRepo, type Device, type Installer, type Release } from '../../lib/releases'
import { SetupGuide } from '../connect/SetupGuide'

const REPO = releaseRepo(import.meta.env.VITE_RELEASE_REPO)
const size = (mb: number) => (mb > 0 ? `${mb.toFixed(1)} MB` : '')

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

const action = 'mt-auto inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold'
const strong = `${action} bg-accent text-on-accent hover:bg-accent/90`
const quiet = `${action} border border-line hover:bg-sunk`

function Card({ icon: Icon, title, text, here = false, note, className = '', children }: {
  icon: typeof Monitor; title: string; text: string; here?: boolean; note?: string; className?: string; children?: ReactNode
}) {
  return (
    <article className={`card relative flex min-w-0 flex-col gap-3 p-5 ${here ? 'border-accent' : ''} ${className}`}>
      {here && <span className="absolute top-5 right-5 rounded-md bg-accent px-2 py-1 text-xs font-semibold text-on-accent">For this device</span>}
      <span className="grid size-11 place-items-center rounded-lg bg-accent-soft text-accent"><Icon size={22} aria-hidden /></span>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="text-sm leading-relaxed text-muted">{text}</p>
      {children}
      {note && <p className="num text-xs leading-relaxed text-muted">{note}</p>}
    </article>
  )
}

export function GetMonify({ signedIn }: { signedIn: boolean }) {
  const [device] = useState<Device>(() => detectDevice(navigator.userAgent, navigator.maxTouchPoints))
  const [release, setRelease] = useState<Release | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [guide, setGuide] = useState('claude')
  const [copied, setCopied] = useState(false)
  const steps = useRef<HTMLDivElement>(null)
  const install = useInstall()
  const origin = window.location.origin

  useEffect(() => {
    let alive = true
    api.setup().then((found) => { if (alive) setSetup(found) }).catch(() => {})
    // If GitHub cannot be reached, people can still use the web app.
    if (REPO) latestRelease(REPO).then((found) => { if (alive) setRelease(found) }).catch(() => {})
    return () => { alive = false }
  }, [])

  const openGuide = (id: string) => {
    setGuide(id)
    steps.current?.scrollIntoView({ block: 'start' })
    steps.current?.focus({ preventScroll: true })
  }
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(`${origin}/mcp`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { openGuide('other') } // that guide shows the address
  }

  /** Public releases come first. Otherwise, use a test app from this server. */
  const app = (kind: Installer, extension: string, testNote: string) => {
    const published = release?.files[kind]
    const local = setup?.downloads[kind]
    const file = published ?? (local && { url: local.url, mb: local.bytes / 1e6 })
    if (!file) return { note: undefined, button: null }
    return {
      note: published ? [release?.tag, size(file.mb)].filter(Boolean).join(', ') : `Test app, ${size(file.mb)}. ${testNote}`,
      button: (
        <a href={file.url} download className={device === kind ? strong : quiet}>
          <Download size={16} aria-hidden /> Download {extension}
        </a>
      ),
    }
  }
  const windows = app('windows', '.exe', 'It opens Monify running on the same PC. Windows may warn that it is not signed.')
  const android = app('android', '.apk', 'It connects by USB to Monify on your PC. It has not been tested on a phone yet.')
  const mac = app('mac', '.dmg', 'It opens Monify running on the same Mac.')
  const on = setup?.mcp === 'read' || setup?.mcp === 'paper'

  return (
    <>
      <section id="get" className="scroll-mt-20 border-b border-line py-14 sm:py-20">
        <h2 className="font-display text-3xl font-semibold sm:text-4xl">Use Monify in your browser, or install it</h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">Choose the version for your device. Every version needs a connection to a Monify server.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Card icon={Globe} title="Web" text="Nothing to download. Works in any modern browser." className="sm:col-span-2" here={device === 'other'}
            note="In Chrome or Edge, you can also install it from the browser menu.">
            {install
              ? <button type="button" onClick={install} className={quiet}><Download size={16} aria-hidden /> Install web app</button>
              : <Link to={signedIn ? '/app' : '/signup'} className={device === 'other' ? strong : quiet}>Continue on the web</Link>}
          </Card>
          <Card icon={Monitor} title="Windows" text="For Windows 10 and 11." className="lg:col-span-2" here={device === 'windows'}
            note={windows.note ?? 'No .exe is available here yet. Install the web app from Chrome or Edge.'}>{windows.button}</Card>
          <Card icon={Smartphone} title="Android" text="For Android phones and tablets." className="lg:col-span-2" here={device === 'android'}
            note={android.note ?? 'No .apk is available here yet. In Chrome, choose Add to Home screen.'}>{android.button}</Card>
          <Card icon={Laptop} title="Mac" text="In Safari on macOS Sonoma or later, choose File, then Add to Dock. In Chrome or Edge, use the install icon."
            className="lg:col-span-3" here={device === 'mac'} note={mac.note ?? 'There is no .dmg yet, so this installs the web app.'}>{mac.button}</Card>
          <Card icon={TabletSmartphone} title="iPhone and iPad" text="In Safari, tap Share, then Add to Home Screen."
            className="lg:col-span-3" here={device === 'ios'} note="This installs the web app. An App Store version is not available." />
        </div>
      </section>

      <section id="connect" className="scroll-mt-20 border-b border-line py-14 sm:py-20">
        <h2 className="font-display text-3xl font-semibold sm:text-4xl">Connect Monify to your AI</h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
          Use MCP, the Claude plugin, or your terminal. {setup?.mcp === 'paper' && 'You can allow demo orders, which use virtual money. '}Monify cannot place real trades.
        </p>
        {setup && !on && (
          <p role="status" className="mt-5 max-w-2xl rounded-md bg-warn-soft px-4 py-3 text-sm">
            AI connections are turned off on this site. You can read the steps and download the files, but they cannot connect until it is turned on.
          </p>
        )}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card icon={Plug} title="MCP server" text="For Claude Code, Codex, Gemini CLI, Cursor, VS Code and other compatible apps." note={`${origin}/mcp`}>
            <button type="button" onClick={copyAddress} className={strong}>
              {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}<span aria-live="polite">{copied ? 'Copied' : 'Copy address'}</span>
            </button>
            <button type="button" onClick={() => openGuide('claude')} className={`${quiet} !mt-0`}>Show setup steps</button>
          </Card>
          <Card icon={Puzzle} title="Claude plugin" text="Adds Monify's tools and safety rules to Claude Code." note="Unzip it, then follow the setup steps.">
            <a href="/cli/monify-claude-plugin.zip" download className={quiet}><Download size={16} aria-hidden /> Download .zip</a>
            <button type="button" onClick={() => openGuide('plugin')} className={`${quiet} !mt-0`}>Show setup steps</button>
          </Card>
          <Card icon={SquareTerminal} title="Terminal and SSH" text="Use Monify on your computer, or on a server over SSH." note="Needs Node.js 20 or newer.">
            <a href="/cli/monify.mjs" download className={quiet}><Download size={16} aria-hidden /> Download command</a>
            <button type="button" onClick={() => openGuide('terminal')} className={`${quiet} !mt-0`}>Show setup steps</button>
          </Card>
          <Card icon={KeyRound} title="API tokens" text="Choose what each app can do. Tokens expire, and you can revoke them anytime." note="Each token is shown only once.">
            <Link to={signedIn ? '/app/connect' : '/login?next=%2Fapp%2Fconnect'} className={quiet}>{!signedIn ? 'Log in to manage tokens' : on ? 'Create a token' : 'Manage tokens'}</Link>
          </Card>
        </div>
        <div ref={steps} tabIndex={-1} role="region" aria-label="Setup steps" className="card mt-6 scroll-mt-20 p-4 sm:p-6">
          <SetupGuide key={guide} origin={origin} initial={guide} />
        </div>
      </section>
    </>
  )
}
