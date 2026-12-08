// Reported posts, replies and chat messages, for admins (the emails in MONIFY_ADMIN_EMAILS on the server).
// Restore puts it back and clears its reports; Remove deletes it.
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../components/app/Toast'

interface Item { kind: 'post' | 'comment' | 'chat'; target_id: number; reports: number; reasons: string; last: string; hidden: boolean; text: string; author: string }
const btn = 'inline-flex min-h-10 items-center rounded-md border border-line bg-panel px-3 text-sm font-semibold hover:bg-sunk'

export function AdminReports() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => api.social.adminReports().then((r) => setItems(r.items as Item[]), (e) => setError((e as Error).message))
  useEffect(() => { document.title = 'Reports · KellyOS'; load() }, [])
  const act = async (it: Item, action: 'restore' | 'remove') => {
    try { await api.social.adminAct(it.kind, it.target_id, action); toast.ok(action === 'restore' ? 'Restored.' : 'Removed.'); setItems((l) => l && l.filter((x) => x !== it)) }
    catch (e) { toast.err((e as Error).message) }
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="page-title">Reports</h1>
        <p className="text-sm text-muted">Hidden after two reports, or at once when an admin reports. Restore puts it back; Remove deletes it.</p>
      </header>
      {error && <p className="card p-4 text-sm text-down" role="alert">{error === 'Not found.' ? 'This page is for admins only.' : error}</p>}
      {items && !items.length && <p className="card p-6 text-center text-sm text-muted">Nothing to review.</p>}
      <ul className="space-y-3">
        {items?.map((it) => (
          <li key={`${it.kind}-${it.target_id}`} className="card space-y-2 p-4">
            <p className="text-xs text-muted">
              {it.kind === 'chat' ? 'Chat message' : it.kind === 'comment' ? 'Reply' : 'Post'} by <b className="text-ink">@{it.author}</b> · {it.reports} {it.reports === 1 ? 'report' : 'reports'} ({it.reasons}) · {it.hidden ? 'hidden' : 'still visible'}
            </p>
            <p className="whitespace-pre-line text-sm">{it.text || '(no text: a shared run)'}</p>
            <div className="flex gap-2">
              <button className={btn} onClick={() => act(it, 'restore')}>Restore</button>
              <button className={`${btn} text-down`} onClick={() => act(it, 'remove')}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
