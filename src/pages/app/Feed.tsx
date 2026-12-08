// The community: Reddit-style boards for India, US, Strategies, IPO and Beginners, plus a room for every stock.
// Each has posts (threads, backtests and practice results) with useful/not-useful votes and threaded replies,
// and a live chat. Votes rank how useful a post is, never how much money it made (SOCIAL_PLAN.md, rule 5).
import { AnimatePresence, motion } from 'motion/react'
import { ArrowBigDown, ArrowBigUp, Code2, Flag, Hash, MessageSquare, MessagesSquare, PenSquare, Send, Share2, Sparkles, Trash2, UserCheck, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, type ChatMessage, type Post, type PostComment, type SocialSettings } from '../../lib/api'
import { AI_PROVIDERS, loadAiKey } from '../../lib/aiKey'
import { DUR, EASE } from '../../lib/motion'
import { toast } from '../../components/app/Toast'
import { SymbolSearch } from '../../components/app/SymbolSearch'
import { RunCard } from '../../components/social/RunCard'

const btn = 'inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-sm font-semibold hover:bg-sunk disabled:opacity-50'
const quiet = 'inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 text-sm text-muted hover:bg-sunk hover:text-ink disabled:opacity-50'
const field = 'block min-h-11 w-full rounded-md border border-line bg-sunk px-3 py-2 text-sm'
const REASONS: [string, string][] = [['tips', 'Gives tips or targets'], ['misleading', 'Misleading'], ['spam', 'Spam or selling'], ['abuse', 'Abusive'], ['other', 'Something else']]
const FIXED: Record<string, { name: string; about: string }> = {
  india: { name: 'India', about: 'NSE and BSE stocks, Nifty, Sensex and Indian market news.' },
  us: { name: 'US', about: 'US stocks, ETFs and the S&P 500 and Nasdaq.' },
  strategies: { name: 'Strategies', about: 'Backtests, scripts and what held up or broke.' },
  ipo: { name: 'IPO', about: 'Upcoming listings, grey market estimates and how past IPOs went.' },
  beginners: { name: 'Beginners', about: 'Questions about orders, charges, charts and the app. No question is too basic.' },
}
type Sort = 'hot' | 'new' | 'top'

const stockOf = (room: string) => room.startsWith('stock:') ? room.slice(6) : null
const tickerOf = (s: string) => s.replace(/\.(NS|BO)$/, '')
const roomName = (room: string | null) => !room ? 'All communities' : FIXED[room]?.name ?? `$${tickerOf(stockOf(room) ?? room)}`
const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function Avatar({ handle, url, size = 40 }: { handle: string; url: string | null; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-full border border-note-line bg-note font-semibold text-note-ink" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {url ? <img src={url} alt="" width={size} height={size} className="size-full object-cover" /> : handle[0]?.toUpperCase()}
    </span>
  )
}

/** Up and down arrows with the score between. The number rolls when it changes. */
function Votes({ score, mine, onVote, disabled, row = false }: { score: number; mine: number; onVote: (v: -1 | 0 | 1) => void; disabled?: boolean; row?: boolean }) {
  return (
    <div className={`flex items-center ${row ? 'flex-row gap-0.5' : 'flex-col'}`}>
      <button type="button" aria-label="Useful" aria-pressed={mine === 1} disabled={disabled} onClick={() => onVote(mine === 1 ? 0 : 1)}
        className={`grid size-8 place-items-center rounded-md hover:bg-sunk disabled:opacity-40 ${mine === 1 ? 'text-accent' : 'text-muted'}`}>
        <ArrowBigUp size={20} fill={mine === 1 ? 'currentColor' : 'none'} aria-hidden />
      </button>
      <span className="relative h-5 min-w-6 overflow-hidden text-center text-sm font-semibold num" aria-label={`Score ${score}`}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={score} className="block" initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: DUR.quick, ease: EASE }}>{score}</motion.span>
        </AnimatePresence>
      </span>
      <button type="button" aria-label="Not useful" aria-pressed={mine === -1} disabled={disabled} onClick={() => onVote(mine === -1 ? 0 : -1)}
        className={`grid size-8 place-items-center rounded-md hover:bg-sunk disabled:opacity-40 ${mine === -1 ? 'text-ink' : 'text-muted'}`}>
        <ArrowBigDown size={20} fill={mine === -1 ? 'currentColor' : 'none'} aria-hidden />
      </button>
    </div>
  )
}

export function Feed() {
  const [params, setParams] = useSearchParams()
  const room = params.get('c')
  const tab = params.get('tab') === 'chat' && room ? 'chat' : 'posts'
  const set = (next: Record<string, string | null>) => setParams((p) => {
    const q = new URLSearchParams(p)
    for (const [k, v] of Object.entries(next)) if (v == null) q.delete(k); else q.set(k, v)
    return q
  }, { replace: false })
  const [settings, setSettings] = useState<SocialSettings | null>(null)
  const [rooms, setRooms] = useState<{ id: string; posts: number }[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => { document.title = `${roomName(room)} · Community · KellyOS` }, [room])
  useEffect(() => { api.social.settings().then((r) => setSettings(r.settings), () => {}) }, [])
  useEffect(() => {
    api.social.communities().then((r) => {
      setRooms(r.stockRooms); setCounts(Object.fromEntries(r.communities.map((x) => [x.id, x.posts])))
    }, () => {})
  }, [room])
  const canAct = !!settings?.on
  const about = room ? FIXED[room]?.about ?? `Talk about ${tickerOf(stockOf(room) ?? '')}: results, charts and how your tests on it went.` : 'Everything from every community, most useful first.'

  return (
    <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start" aria-label="Communities">
        <nav className="-mx-3 flex gap-1 overflow-x-auto px-3 pb-1 lg:mx-0 lg:block lg:space-y-0.5 lg:overflow-visible lg:px-0">
          {[null, ...Object.keys(FIXED)].map((id) => (
            <button key={id ?? 'all'} onClick={() => set({ c: id, tab: id ? params.get('tab') : null })} aria-current={room === id ? 'page' : undefined}
              className={`flex min-h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-semibold lg:w-full ${room === id ? 'bg-panel text-ink shadow-[inset_0_0_0_1px_var(--line)]' : 'text-muted hover:bg-panel hover:text-ink'}`}>
              <Hash size={15} aria-hidden className={room === id ? 'text-accent' : ''} />
              <span className="flex-1 text-left">{id ? FIXED[id].name : 'All'}</span>
              {id && counts[id] ? <span className="hidden text-xs font-normal text-muted lg:inline">{counts[id]}</span> : null}
            </button>
          ))}
        </nav>
        <section className="hidden space-y-2 lg:block">
          <h2 className="px-3 pt-2 text-xs font-semibold text-muted">Stock rooms</h2>
          <SymbolSearch placeholder="Open a stock room" onPick={(r) => set({ c: `stock:${r.symbol}` })} />
          <ul className="space-y-0.5">
            {rooms.slice(0, 12).map((r) => (
              <li key={r.id}>
                <button onClick={() => set({ c: r.id })} aria-current={room === r.id ? 'page' : undefined}
                  className={`flex min-h-9 w-full items-center gap-2 rounded-md px-3 text-sm ${room === r.id ? 'bg-panel font-semibold' : 'text-muted hover:bg-panel hover:text-ink'}`}>
                  <span className="flex-1 text-left">${tickerOf(stockOf(r.id) ?? '')}</span><span className="text-xs">{r.posts}</span>
                </button>
              </li>
            ))}
            {!rooms.length && <li className="px-3 text-xs text-muted">No stock rooms yet. Search a stock to open one.</li>}
          </ul>
        </section>
      </aside>

      <div className="min-w-0 space-y-4">
        <header className="card flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <h1 className="page-title flex items-center gap-2">{room ? <Hash size={22} className="text-accent" aria-hidden /> : null}{roomName(room)}</h1>
            <p className="text-sm text-muted">{about}</p>
            {room && stockOf(room) && <Link to={`/app/stock/${encodeURIComponent(stockOf(room)!)}`} className="mt-1 inline-block text-sm font-semibold text-accent">Open the {tickerOf(stockOf(room)!)} chart</Link>}
          </div>
          {room && (
            <div role="tablist" aria-label="Room view" className="inline-flex rounded-md border border-line bg-sunk p-1">
              {(['posts', 'chat'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => set({ tab: t === 'chat' ? 'chat' : null })}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-sm font-semibold ${tab === t ? 'bg-panel text-ink' : 'text-muted hover:text-ink'}`}>
                  {t === 'posts' ? <><MessageSquare size={15} aria-hidden /> Posts</> : <><MessagesSquare size={15} aria-hidden /> Live chat</>}
                </button>
              ))}
            </div>
          )}
        </header>

        {settings && !settings.on && (
          <p className="card p-4 text-sm">
            You can read everything. To post, vote, reply or chat, turn on <b>social mode</b> on your <Link to="/app/profile" className="font-semibold text-accent underline">profile</Link>.
          </p>
        )}

        {tab === 'chat' && room ? <Chat room={room} canAct={canAct} /> : <Posts room={room} canAct={canAct} openRoom={(id) => set({ c: id, tab: null })} />}
      </div>
    </div>
  )
}

/** Marks posts as seen once at least 60% of one has been on screen for a second. Sent in small batches. */
function useSeen() {
  const queue = useRef(new Set<number>())
  const sent = useRef(new Set<number>())
  useEffect(() => {
    const flush = () => {
      const ids = [...queue.current]; queue.current.clear()
      if (ids.length) api.social.seen(ids).catch(() => {})
    }
    const t = setInterval(flush, 3000)
    return () => { clearInterval(t); flush() }
  }, [])
  const watched = useRef(new Map<number, HTMLElement>())
  return useCallback((node: HTMLElement | null, id: number) => {
    // React calls the ref on every render; watch each post's element once.
    if (!node || sent.current.has(id) || watched.current.get(id) === node) return
    watched.current.set(id, node)
    let timer = 0
    const io = new IntersectionObserver(([entry]) => {
      clearTimeout(timer)
      if (entry.intersectionRatio >= 0.6) timer = window.setTimeout(() => { sent.current.add(id); queue.current.add(id); io.disconnect() }, 1000)
    }, { threshold: [0, 0.6] })
    io.observe(node)
  }, [])
}

function Posts({ room, canAct, openRoom }: { room: string | null; canAct: boolean; openRoom: (id: string) => void }) {
  // For you is the default on All; a single community opens on Hot.
  const [sort, setSort] = useState<Sort | 'foryou'>(room ? 'hot' : 'foryou')
  useEffect(() => { setSort((s) => (room && s === 'foryou' ? 'hot' : s)) }, [room])
  const [following, setFollowing] = useState(false)
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [compose, setCompose] = useState<'thread' | 'practice' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const offset = useRef(0)
  const markSeen = useSeen()
  const forYou = sort === 'foryou' && !room && !following

  const load = useCallback(async (reset: boolean) => {
    setLoading(true)
    try {
      if (forYou) {
        const have = reset ? [] : (posts ?? []).map((p) => p.id)
        const r = await api.social.forYou(have)
        setPosts((p) => (reset || !p ? r.posts : [...p, ...r.posts])); setMore(r.more)
      } else {
        const at = reset ? 0 : offset.current
        const r = await api.social.feed({ view: following ? 'following' : 'all', sort: sort === 'foryou' ? 'hot' : sort, community: room, offset: at })
        offset.current = r.next ?? at
        setPosts((p) => (reset || !p ? r.posts : [...p, ...r.posts])); setMore(r.next != null)
      }
      setError(null)
    } catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }, [room, sort, following, forYou, posts])
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => { setPosts(null); offset.current = 0; loadRef.current(true) }, [room, sort, following])

  // Infinite scroll: the next page loads as the end of the list comes near.
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = end.current
    if (!node || !more) return
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting && !loading) loadRef.current(false) }, { rootMargin: '600px' })
    io.observe(node)
    return () => io.disconnect()
  }, [more, loading, posts])

  const patch = (id: number, change: Partial<Post> | null) =>
    setPosts((list) => list && (change ? list.map((p) => (p.id === id ? { ...p, ...change } : p)) : list.filter((p) => p.id !== id)))
  const followAll = (author: number, value: boolean) => setPosts((list) => list && list.map((p) => (p.author.id === author ? { ...p, following: value } : p)))
  const added = (post: Post | null) => { setCompose(null); if (post) setPosts((p) => [post, ...(p ?? [])]) }
  const sorts = (room ? ['hot', 'new', 'top'] : ['foryou', 'hot', 'new', 'top']) as (Sort | 'foryou')[]

  return (
    <div className="space-y-4">
      {canAct && (
        <div className="card flex flex-wrap items-center gap-2 p-3">
          <button className={`${btn} main-action flex-1 justify-center border-transparent sm:flex-none`} onClick={() => setCompose((c) => (c === 'thread' ? null : 'thread'))} aria-expanded={compose === 'thread'}>
            <PenSquare size={15} aria-hidden /> Start a thread
          </button>
          <button className={quiet} onClick={() => setCompose((c) => (c === 'practice' ? null : 'practice'))} aria-expanded={compose === 'practice'}><Share2 size={15} aria-hidden /> Share practice results</button>
          <Link to="/app/scripts" className={quiet}><Code2 size={15} aria-hidden /> Share a backtest</Link>
        </div>
      )}
      <AnimatePresence>
        {compose === 'thread' && <ThreadComposer key="t" room={room} onDone={added} />}
        {compose === 'practice' && <PracticeComposer key="p" room={room} onDone={added} />}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Sort posts" className="inline-flex rounded-md border border-line bg-panel p-1">
          {sorts.map((s) => (
            <button key={s} role="tab" aria-selected={sort === s} onClick={() => setSort(s)}
              className={`min-h-9 rounded px-3 text-sm font-semibold ${sort === s ? 'bg-sunk text-ink' : 'text-muted hover:text-ink'}`}>
              {s === 'foryou' ? 'For you' : s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm text-muted"><input type="checkbox" checked={following} onChange={(e) => setFollowing(e.target.checked)} /> Only people I follow</label>
      </div>
      {forYou && <p className="-mt-2 text-xs text-muted">Picked from who you follow, the rooms you use and your watchlist. Never ranked by returns.</p>}

      {error && <p className="card p-4 text-sm text-down" role="alert">{error}</p>}
      {!posts && !error && <p className="card p-4 text-sm text-muted" role="status">Loading posts…</p>}
      {posts && !posts.length && (
        <p className="card p-6 text-center text-sm text-muted">
          {following ? 'Nobody you follow has posted here yet.' : canAct ? 'Nothing here yet. Start the first thread.' : 'Nothing here yet.'}
        </p>
      )}
      <ol className="space-y-3">
        <AnimatePresence initial={false}>
          {posts?.map((p) => (
            <motion.li key={p.id} ref={(node) => { if (!p.mine) markSeen(node, p.id) }} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: DUR.standard, ease: EASE }}>
              {p.reason && <p className="mb-1 flex items-center gap-1.5 px-1 text-xs text-muted"><Sparkles size={12} aria-hidden /> {p.reason}</p>}
              <PostItem post={p} canAct={canAct} showRoom={!room} openRoom={openRoom} onChange={(c) => patch(p.id, c)} onFollow={followAll} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      <div ref={end} aria-hidden />
      {loading && posts && <p className="py-3 text-center text-sm text-muted" role="status">Loading more…</p>}
      {posts && posts.length > 0 && !more && !loading && (
        <div className="card space-y-2 p-5 text-center">
          <p className="font-semibold">You’re all caught up</p>
          <p className="text-sm text-muted">That is everything new for you. Practise a strategy, or come back later.</p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Link to="/app/scripts" className={btn}><Code2 size={15} aria-hidden /> Open Scripts</Link>
            {sort !== 'top' && <button className={btn} onClick={() => setSort('top')}>See top posts</button>}
          </div>
        </div>
      )}
    </div>
  )
}
function RoomPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="space-y-1 text-sm"><span className="font-semibold">Community</span>
      <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(FIXED).map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
        {stockOf(value) && <option value={value}>${tickerOf(stockOf(value)!)} room</option>}
      </select>
    </label>
  )
}

function ThreadComposer({ room, onDone }: { room: string | null; onDone: (post: Post | null) => void }) {
  const [community, setCommunity] = useState(room ?? 'beginners')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { onDone((await api.social.shareText({ community, title, body: text })).post); toast.ok('Thread posted.') }
    catch (err) { toast.err((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <motion.form initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onSubmit={submit} className="card space-y-3 p-4">
      <RoomPicker value={community} onChange={setCommunity} />
      <label className="block space-y-1 text-sm"><span className="font-semibold">Title</span>
        <input className={field} value={title} maxLength={120} required onChange={(e) => setTitle(e.target.value)} placeholder="Ask a question or start a discussion" /></label>
      <label className="block space-y-1 text-sm"><span className="font-semibold">Text (optional)</span>
        <textarea className={`${field} min-h-24`} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder="No tips, price targets, links or phone numbers." /></label>
      <div className="flex gap-2">
        <button className={`${btn} main-action border-transparent`} disabled={busy || title.trim().length < 4}>{busy ? 'Posting…' : 'Post'}</button>
        <button type="button" className={btn} onClick={() => onDone(null)}>Cancel</button>
      </div>
    </motion.form>
  )
}

function PracticeComposer({ room, onDone }: { room: string | null; onDone: (post: Post | null) => void }) {
  const [currency, setCurrency] = useState<'INR' | 'USD'>(room === 'us' ? 'USD' : 'INR')
  const [community, setCommunity] = useState(room ?? (currency === 'USD' ? 'us' : 'india'))
  const [days, setDays] = useState<7 | 30 | 90 | 365>(30)
  const [caption, setCaption] = useState('')
  const [showCash, setShowCash] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { onDone((await api.social.sharePractice({ currency, days, caption, showCash, community })).post); toast.ok('Shared.') }
    catch (err) { toast.err((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <motion.form initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onSubmit={submit} className="card space-y-3 p-4">
      <h2 className="font-semibold">Share practice results</h2>
      <p className="text-xs text-muted">Made from your filled practice orders: realised profit or loss, win rate and trade count. Your cash stays hidden unless you tick the box.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <RoomPicker value={community} onChange={setCommunity} />
        <label className="space-y-1 text-sm"><span className="font-semibold">Market</span>
          <select className={field} value={currency} onChange={(e) => setCurrency(e.target.value as 'INR')}><option value="INR">India (₹)</option><option value="USD">US ($)</option></select></label>
        <label className="space-y-1 text-sm"><span className="font-semibold">Period</span>
          <select className={field} value={days} onChange={(e) => setDays(Number(e.target.value) as 30)}>{[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}</select></label>
      </div>
      <label className="block space-y-1 text-sm"><span className="font-semibold">Caption (optional)</span>
        <textarea className={`${field} min-h-16`} maxLength={280} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What did you learn? No tips, targets or links." /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showCash} onChange={(e) => setShowCash(e.target.checked)} /> Show my cash balance on this post</label>
      <div className="flex gap-2">
        <button className={`${btn} main-action border-transparent`} disabled={busy}>{busy ? 'Sharing…' : 'Share'}</button>
        <button type="button" className={btn} onClick={() => onDone(null)}>Cancel</button>
      </div>
    </motion.form>
  )
}

function PostItem({ post, canAct, showRoom, openRoom, onChange, onFollow }: {
  post: Post; canAct: boolean; showRoom: boolean; openRoom: (id: string) => void
  onChange: (c: Partial<Post> | null) => void; onFollow: (author: number, following: boolean) => void
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState<'comments' | 'ask' | 'report' | null>(null)
  const toggle = (what: typeof open) => setOpen((o) => (o === what ? null : what))
  const vote = async (value: -1 | 0 | 1) => {
    const before = { score: post.score, myVote: post.myVote }
    onChange({ score: post.score - post.myVote + value, myVote: value })
    try { onChange(await api.social.vote(post.id, value)) } catch (e) { onChange(before); toast.err((e as Error).message) }
  }
  const follow = async () => {
    try {
      if (post.following) await api.social.unfollow(post.author.id); else await api.social.follow(post.author.id)
      onFollow(post.author.id, !post.following)
    } catch (e) { toast.err((e as Error).message) }
  }
  const remove = async () => {
    if (!window.confirm('Delete this post? Its replies go with it.')) return
    try { await api.social.remove(post.id); onChange(null); toast.ok('Post deleted.') } catch (e) { toast.err((e as Error).message) }
  }
  const report = async (reason: string) => {
    try { await api.social.report(post.id, reason); onChange(null); toast.ok('Reported. The post is hidden until it is reviewed.') } catch (e) { toast.err((e as Error).message) }
  }
  const kind = post.kind === 'backtest' ? `backtest${post.stats?.symbol ? ` on ${tickerOf(post.stats.symbol)}` : ''}` : post.kind === 'practice' ? 'practice results' : 'thread'

  return (
    <article className="card flex gap-2 p-3 sm:p-4" aria-label={`${post.title ?? kind} by @${post.author.handle}`}>
      <div className="-ml-1 shrink-0"><Votes score={post.score} mine={post.myVote} onVote={vote} disabled={!canAct || post.mine} /></div>
      <div className="min-w-0 flex-1 space-y-3">
        <header className="flex items-start gap-2.5">
          <Avatar handle={post.author.handle} url={post.author.avatar} size={32} />
          <div className="min-w-0 flex-1 text-sm">
            <p className="flex flex-wrap items-center gap-x-1.5">
              {showRoom && <button onClick={() => openRoom(post.community)} className="font-semibold text-accent hover:underline">{stockOf(post.community) ? '' : '#'}{roomName(post.community)}</button>}
              <b>@{post.author.handle}</b>
              <span className="text-muted">· {kind} · {ago(post.createdAt)}</span>
            </p>
            {post.author.bio && <p className="truncate text-xs text-muted">{post.author.bio}</p>}
          </div>
          {!post.mine && canAct && (
            <button className={quiet} onClick={follow} aria-pressed={post.following}>
              {post.following ? <><UserCheck size={15} aria-hidden /> <span className="hidden sm:inline">Following</span></> : <><UserPlus size={15} aria-hidden /> <span className="hidden sm:inline">Follow</span></>}
            </button>
          )}
        </header>
        {post.underReview && <p className="rounded-md border border-line bg-sunk px-3 py-2 text-xs">Someone reported this post. Others cannot see it until it is reviewed.</p>}
        {post.title && <h2 className="text-lg font-semibold leading-snug">{post.title}</h2>}
        {post.caption && <p className="whitespace-pre-line text-sm">{post.caption}</p>}
        {post.stats && <RunCard stats={post.stats} replay />}
        {post.stats?.cash && <p className="text-xs text-muted">Cash shown by the author: {post.stats.currency === 'INR' ? '₹' : '$'}{Math.round(post.stats.cash.start).toLocaleString('en-IN')} at the start, {post.stats.currency === 'INR' ? '₹' : '$'}{Math.round(post.stats.cash.end).toLocaleString('en-IN')} now.</p>}
        <footer className="-ml-2 flex flex-wrap items-center gap-0.5">
          <button className={quiet} onClick={() => toggle('comments')} aria-expanded={open === 'comments'}><MessageSquare size={15} aria-hidden /> {post.comments ? `${post.comments} ${post.comments === 1 ? 'reply' : 'replies'}` : 'Reply'}</button>
          <button className={quiet} onClick={() => toggle('ask')} aria-expanded={open === 'ask'}><Sparkles size={15} aria-hidden /> Ask AI</button>
          {post.code && <button className={quiet} onClick={() => navigate('/app/scripts', { state: { shared: { name: post.stats?.title ?? 'Shared script', symbol: post.stats?.symbol ?? null, code: post.code } } })}><Code2 size={15} aria-hidden /> Open in Scripts</button>}
          <span className="flex-1" />
          {post.mine
            ? <button className={quiet} onClick={remove} aria-label="Delete post"><Trash2 size={15} aria-hidden /></button>
            : <button className={quiet} onClick={() => toggle('report')} aria-expanded={open === 'report'} aria-label="Report post"><Flag size={15} aria-hidden /></button>}
        </footer>
        {open === 'report' && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Why are you reporting this post?">
            {REASONS.map(([id, label]) => <button key={id} className={btn} onClick={() => report(id)}>{label}</button>)}
          </div>
        )}
        {open === 'comments' && <Comments postId={post.id} canAct={canAct} onCount={(n) => onChange({ comments: n })} />}
        {open === 'ask' && <AskBox postId={post.id} />}
      </div>
    </article>
  )
}

type Node = PostComment & { replies: Node[] }
function Comments({ postId, canAct, onCount }: { postId: number; canAct: boolean; onCount: (n: number) => void }) {
  const [list, setList] = useState<PostComment[] | null>(null)
  const load = useCallback(() => api.social.comments(postId).then((r) => { setList(r.comments); onCount(r.comments.length) }, (e) => toast.err((e as Error).message)), [postId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])
  const tree = useMemo(() => {
    const nodes = new Map<number, Node>((list ?? []).map((c) => [c.id, { ...c, replies: [] }]))
    const roots: Node[] = []
    for (const n of nodes.values()) (n.parentId != null && nodes.get(n.parentId) ? nodes.get(n.parentId)!.replies : roots).push(n)
    return roots
  }, [list])
  const setOne = (id: number, change: Partial<PostComment>) => setList((l) => l && l.map((c) => (c.id === id ? { ...c, ...change } : c)))
  return (
    <section className="space-y-3 border-t border-line pt-3" aria-label="Replies">
      {canAct ? <ReplyBox postId={postId} onSent={load} placeholder="Add a reply. No tips or links." /> : <p className="text-xs text-muted">Turn on social mode on your profile to reply.</p>}
      {!list && <p className="text-xs text-muted">Loading replies…</p>}
      {list && !list.length && <p className="text-xs text-muted">No replies yet.</p>}
      <ul className="space-y-3">{tree.map((n) => <CommentNode key={n.id} node={n} postId={postId} canAct={canAct} depth={0} reload={load} setOne={setOne} />)}</ul>
    </section>
  )
}

function ReplyBox({ postId, parentId, onSent, placeholder, autoFocus }: { postId: number; parentId?: number; onSent: () => void; placeholder: string; autoFocus?: boolean }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { await api.social.comment(postId, text, parentId); setText(''); onSent() } catch (err) { toast.err((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={send} className="flex gap-2">
      <input className={field} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Write a reply" autoFocus={autoFocus} />
      <button className={btn} disabled={busy || !text.trim()}>Send</button>
    </form>
  )
}

function CommentNode({ node, postId, canAct, depth, reload, setOne }: { node: Node; postId: number; canAct: boolean; depth: number; reload: () => void; setOne: (id: number, c: Partial<PostComment>) => void }) {
  const [replying, setReplying] = useState(false)
  const [folded, setFolded] = useState(false)
  const vote = async (value: -1 | 0 | 1) => {
    const before = { score: node.score, myVote: node.myVote }
    setOne(node.id, { score: node.score - node.myVote + value, myVote: value })
    try { setOne(node.id, await api.social.voteComment(node.id, value)) } catch (e) { setOne(node.id, before); toast.err((e as Error).message) }
  }
  const act = async (work: () => Promise<unknown>, done: string) => { try { await work(); toast.ok(done); reload() } catch (err) { toast.err((err as Error).message) } }
  return (
    <li className="text-sm">
      <div className="flex gap-2">
        <Avatar handle={node.author.handle} url={node.author.avatar} size={26} />
        <div className="min-w-0 flex-1">
          <p><b>@{node.author.handle}</b> <span className="text-xs text-muted">{ago(node.createdAt)}</span>
            {node.replies.length > 0 && <button className="ml-2 text-xs text-muted hover:text-ink" onClick={() => setFolded((f) => !f)} aria-expanded={!folded}>{folded ? `[+${node.replies.length}]` : '[−]'}</button>}</p>
          <p className="whitespace-pre-line">{node.body}</p>
          <div className="-ml-2 flex flex-wrap items-center">
            <Votes row score={node.score} mine={node.myVote} onVote={vote} disabled={!canAct || node.mine} />
            {canAct && depth < 5 && <button className={quiet} onClick={() => setReplying((r) => !r)}>Reply</button>}
            {node.mine
              ? <button className={quiet} aria-label="Delete reply" onClick={() => act(() => api.social.removeComment(node.id), 'Reply deleted.')}><Trash2 size={14} aria-hidden /></button>
              : <button className={quiet} aria-label="Report reply" onClick={() => act(() => api.social.reportComment(node.id, 'other'), 'Reported. The reply is hidden until it is reviewed.')}><Flag size={14} aria-hidden /></button>}
          </div>
          {replying && <ReplyBox postId={postId} parentId={node.id} autoFocus placeholder={`Reply to @${node.author.handle}`} onSent={() => { setReplying(false); reload() }} />}
        </div>
      </div>
      {!folded && node.replies.length > 0 && (
        <ul className="mt-3 ml-3 space-y-3 border-l-2 border-line pl-3">
          {node.replies.map((r) => <CommentNode key={r.id} node={r} postId={postId} canAct={canAct} depth={depth + 1} reload={reload} setOne={setOne} />)}
        </ul>
      )}
    </li>
  )
}

/** Live chat for one room. Asks for new messages every 4 seconds while the tab is visible. */
function Chat({ room, canAct }: { room: string; canAct: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loaded, setLoaded] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const last = useRef(0)
  const box = useRef<HTMLOListElement>(null)
  const pinned = useRef(true)
  const poll = useCallback(async () => {
    try {
      const r = await api.social.chat(room, last.current)
      if (r.messages.length) {
        last.current = r.messages[r.messages.length - 1].id
        setMessages((m) => [...m, ...r.messages].slice(-300))
      }
      setLoaded(true)
    } catch { /* keep trying */ }
  }, [room])
  // A live stream when the server can keep one open; otherwise ask every 4 seconds while the tab is visible.
  const [live, setLive] = useState(false)
  useEffect(() => {
    last.current = 0; setMessages([]); setLoaded(false); setLive(false)
    let timer = 0
    const fallback = () => {
      if (timer) return
      poll()
      timer = window.setInterval(() => { if (document.visibilityState === 'visible') poll() }, 4000)
    }
    if (typeof EventSource === 'undefined') { fallback(); return () => clearInterval(timer) }
    const source = new EventSource(`/api/social/chat/${encodeURIComponent(room)}/stream?after=${last.current}`)
    let failures = 0
    source.addEventListener('open', () => { failures = 0; setLive(true) })
    source.addEventListener('messages', (e) => {
      const fresh = (JSON.parse((e as MessageEvent).data) as ChatMessage[]).filter((m) => m.id > last.current)
      if (fresh.length) { last.current = fresh[fresh.length - 1].id; setMessages((m) => [...m, ...fresh].slice(-300)) }
      setLoaded(true)
    })
    source.addEventListener('ping', () => setLoaded(true))
    // The browser reconnects by itself; after a few failures in a row, poll instead.
    source.addEventListener('error', () => { if (++failures >= 3) { source.close(); setLive(false); fallback() } })
    return () => { source.close(); clearInterval(timer) }
  }, [room, poll])
  // Stay at the newest message unless the person scrolled up to read.
  useEffect(() => { if (pinned.current && box.current) box.current.scrollTop = box.current.scrollHeight }, [messages])
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { await api.social.sendChat(room, text); setText(''); pinned.current = true; await poll() } catch (err) { toast.err((err as Error).message) } finally { setBusy(false) }
  }
  const drop = (id: number) => setMessages((m) => m.filter((x) => x.id !== id))

  return (
    <section className="card flex h-[min(70dvh,640px)] flex-col" aria-label={`Live chat in ${roomName(room)}`}>
      <p className="border-b border-line px-4 py-2 text-xs text-muted">{live ? <span className="mr-1 inline-block size-1.5 rounded-full bg-[var(--accent)] align-middle" aria-hidden /> : null}Live chat in <b className="text-ink">{roomName(room)}</b>{live ? '' : ' (updates every few seconds)'}. Messages are kept for 7 days. No tips, targets, links or phone numbers.</p>
      <ol ref={box} onScroll={(e) => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}
        className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-live="polite">
        {!loaded && <li className="text-sm text-muted">Loading messages…</li>}
        {loaded && !messages.length && <li className="py-10 text-center text-sm text-muted">It is quiet here. Say hello.</li>}
        <AnimatePresence initial={false}>
          {messages.map((m, i) => {
            const grouped = i > 0 && messages[i - 1].author.id === m.author.id && Date.parse(m.createdAt) - Date.parse(messages[i - 1].createdAt) < 5 * 60_000
            return (
              <motion.li key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.quick }}
                className={`group flex gap-2 rounded-md px-2 py-1 hover:bg-sunk ${grouped ? '' : 'mt-2'}`}>
                <span className="w-7 shrink-0">{!grouped && <Avatar handle={m.author.handle} url={m.author.avatar} size={28} />}</span>
                <div className="min-w-0 flex-1 text-sm">
                  {!grouped && <p><b className={m.mine ? 'text-accent' : ''}>@{m.author.handle}</b> <span className="text-xs text-muted">{new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></p>}
                  <p className="whitespace-pre-line break-words">{m.body}</p>
                </div>
                {m.mine
                  ? <button className={`${quiet} opacity-0 focus:opacity-100 group-hover:opacity-100`} aria-label="Delete message" onClick={() => api.social.removeChat(m.id).then(() => drop(m.id), (e) => toast.err((e as Error).message))}><Trash2 size={14} aria-hidden /></button>
                  : <button className={`${quiet} opacity-0 focus:opacity-100 group-hover:opacity-100`} aria-label="Report message" onClick={() => api.social.reportChat(m.id).then(() => { drop(m.id); toast.ok('Reported. The message is hidden.') }, (e) => toast.err((e as Error).message))}><Flag size={14} aria-hidden /></button>}
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ol>
      {canAct
        ? <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
            <input className={field} value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder={`Message #${roomName(room)}`} aria-label="Write a message" />
            <button className={`${btn} main-action border-transparent`} disabled={busy || !text.trim()} aria-label="Send"><Send size={15} aria-hidden /></button>
          </form>
        : <p className="border-t border-line p-3 text-sm text-muted">Turn on social mode on your <Link to="/app/profile" className="font-semibold text-accent underline">profile</Link> to chat.</p>}
    </section>
  )
}

function AskBox({ postId }: { postId: number }) {
  const key = loadAiKey()
  const [facts, setFacts] = useState<string | null>(null)
  const [question, setQuestion] = useState('Explain this. What are the weak spots, and what should I test next?')
  const [answer, setAnswer] = useState<{ answer: string; footer: string; model: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (key) api.social.facts(postId).then((r) => setFacts(r.facts), () => {}) }, [postId]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!key) return (
    <p className="border-t border-line pt-3 text-sm">
      The AI helper runs on your own key. Add one on your <Link to="/app/profile" className="font-semibold text-accent underline">profile</Link>. Groq, Gemini and OpenRouter have free tiers.
    </p>
  )
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { setAnswer(await api.social.ask({ postId, question, ...key })) } catch (err) { toast.err((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={send} className="space-y-3 border-t border-line pt-3">
      <label className="block space-y-1 text-sm"><span className="font-semibold">Your question</span>
        <textarea className={`${field} min-h-16`} maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted">What will be sent to {AI_PROVIDERS[key.provider].label} ({key.model})</summary>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-sunk p-2 font-mono">{facts ?? 'Loading…'}{'\n\n'}Question: {question}</pre>
        <p className="mt-1 text-muted">Only the post goes out, nothing about your account. Your key is sent for this one request and not stored by KellyOS.</p>
      </details>
      <button className={`${btn} main-action border-transparent`} disabled={busy || !question.trim()}><Sparkles size={15} aria-hidden /> {busy ? 'Asking…' : `Send to ${AI_PROVIDERS[key.provider].label}`}</button>
      {answer && (
        <div className="rounded-md border border-line bg-sunk p-3 text-sm" aria-live="polite">
          <p className="whitespace-pre-line">{answer.answer}</p>
          <p className="mt-2 text-xs text-muted">{answer.model} · {answer.footer}</p>
        </div>
      )}
    </form>
  )
}
