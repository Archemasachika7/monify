import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

// The 404 page and the page shown when a screen crashes. Plain and calm, in the banknote colours.

function Frame({ code, title, body, children }: { code: string; title: string; body: string; children: ReactNode }) {
  return (
    <main className="grid min-h-[70dvh] place-items-center px-6 py-16">
      <div className="max-w-md text-center">
        <p className="num text-sm font-semibold tracking-[0.2em] text-muted">{code}</p>
        <h1 className="page-title mt-2">{title}</h1>
        <p className="mt-3 text-muted">{body}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>
      </div>
    </main>
  )
}

export function NotFound() {
  return (
    <Frame code="404" title="This page isn’t on the map." body="The link may be old or mistyped. Your practice account and its money are safe.">
      <Link to="/" className="main-action">Go to the home page</Link>
      <Link to="/app" className="inline-flex min-h-11 items-center rounded-md border border-line px-4 font-semibold hover:bg-sunk">Open the app</Link>
    </Frame>
  )
}

/** Catches a crash in any screen and shows a way back, instead of a blank page. */
export class ErrorPage extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="min-h-dvh bg-bg text-ink">
        <Frame code="ERROR" title="Something went wrong on this screen." body="Nothing was traded. Reload to try again; if it keeps happening, go back to the dashboard.">
          <button type="button" onClick={() => window.location.reload()} className="main-action">Reload</button>
          <a href="/app" className="inline-flex min-h-11 items-center rounded-md border border-line px-4 font-semibold hover:bg-sunk">Back to the dashboard</a>
        </Frame>
      </div>
    )
  }
}
