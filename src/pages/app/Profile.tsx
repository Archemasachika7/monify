// The profile page: picture, name, handle and bio, email, password and deleting the account.
import { motion } from 'motion/react'
import { Camera, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type Profile as ProfileData, type SocialSettings } from '../../lib/api'
import { AI_PROVIDERS, loadAiKey, saveAiKey } from '../../lib/aiKey'
import { useAuth } from '../../lib/auth'
import { rise, stagger } from '../../lib/motion'
import { toast } from '../../components/app/Toast'
import { UserAvatar } from '../../components/app/UserAvatar'

const field = 'block min-h-11 w-full rounded-md border border-line bg-sunk px-3 py-2 text-sm'
const btn = 'min-h-11 rounded-md border border-line bg-panel px-4 text-sm font-semibold hover:bg-sunk disabled:opacity-50'
const MAX_BIO = 160
const SIDE = 256

/**
 * Crops the picture to the middle square and redraws it at 256 × 256 as WebP (JPEG where WebP is not supported).
 * Redrawing keeps only the pixels, so hidden details such as the camera and location are left behind.
 */
async function squarePicture(file: File): Promise<Blob> {
  if (file.size > 15 * 1024 * 1024) throw new Error('That file is too large. Choose a picture under 15 MB.')
  let image: ImageBitmap
  try { image = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch {
    throw new Error('This picture could not be opened. Use a JPEG, PNG or WebP photo.')
  }
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = SIDE; canvas.height = SIDE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Your browser could not prepare the picture.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIDE, SIDE)
  image.close()
  const encode = (type: string, quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality))
  const webp = await encode('image/webp', 0.85)
  const blob = webp?.type === 'image/webp' ? webp : await encode('image/jpeg', 0.88)
  if (!blob) throw new Error('Your browser could not prepare the picture.')
  return blob
}

export function Profile() {
  const { user, refresh, logout } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState<ProfileData | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { document.title = 'Profile · KellyOS' }, [])
  useEffect(() => { api.profile().then((r) => setData(r.profile), (e) => setError((e as Error).message)) }, [])
  const update = async (next: ProfileData) => { setData(next); await refresh() }

  return (
    <motion.div variants={stagger(5, 0.05)} initial="hidden" animate="show" className="mx-auto max-w-2xl space-y-5">
      <motion.header variants={rise}>
        <h1 className="page-title">Profile</h1>
        <p className="text-sm text-muted">Your picture, name and sign-in details. The feed shows only what you choose, and only while social mode is on.</p>
      </motion.header>
      {error && <p className="card p-4 text-sm text-down" role="alert">{error}</p>}
      {!data && !error && <p className="card p-4 text-sm text-muted" role="status">Loading your profile…</p>}
      {data && <>
        <motion.div variants={rise}><PictureCard data={data} name={user?.name ?? data.name} onChange={update} /></motion.div>
        <motion.div variants={rise}><DetailsCard data={data} onChange={update} /></motion.div>
        <motion.div variants={rise}><SocialCard handle={data.handle} /></motion.div>
        <motion.div variants={rise}><AiKeyCard /></motion.div>
        <motion.div variants={rise}><EmailCard data={data} onChange={update} /></motion.div>
        <motion.div variants={rise}><PasswordCard /></motion.div>
        <motion.div variants={rise}><DeleteCard email={data.email} onDeleted={async () => { await logout(); navigate('/', { replace: true }) }} /></motion.div>
      </>}
    </motion.div>
  )
}

function Card({ title, note, children, danger = false }: { title: string; note?: string; children: ReactNode; danger?: boolean }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={`card space-y-4 p-4 sm:p-5 ${danger ? 'border-down/40' : ''}`}>
      <div>
        <h2 id={id} className={`font-semibold ${danger ? 'text-down' : ''}`}>{title}</h2>
        {note && <p className="mt-0.5 text-sm text-muted">{note}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-semibold">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  )
}

function useBusy() {
  const [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    try { await work() } catch (e) { toast.err((e as Error).message) } finally { setBusy(false) }
  }
  return [busy, run] as const
}

function PictureCard({ data, name, onChange }: { data: ProfileData; name: string; onChange: (p: ProfileData) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, run] = useBusy()
  const choose = (file: File | undefined) => file && run(async () => {
    const picture = await squarePicture(file)
    await onChange((await api.uploadAvatar(picture)).profile)
    toast.ok('Picture updated.')
  })
  return (
    <Card title="Picture" note="Cropped to a square from the middle and made small before upload. Hidden photo details, such as location, are removed.">
      <div className="flex flex-wrap items-center gap-4">
        <UserAvatar user={{ name, avatar_at: data.avatar_at }} size={88} />
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1}
            onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className={`${btn} inline-flex items-center gap-2`} disabled={busy} onClick={() => input.current?.click()}>
            <Camera size={15} aria-hidden />{busy ? 'Uploading…' : data.avatar_at ? 'Change picture' : 'Upload picture'}
          </button>
          {data.avatar_at && (
            <button type="button" className={`${btn} inline-flex items-center gap-2 text-muted`} disabled={busy}
              onClick={() => run(async () => { await onChange((await api.removeAvatar()).profile); toast.ok('Picture removed.') })}>
              <Trash2 size={15} aria-hidden />Remove
            </button>
          )}
        </div>
      </div>
    </Card>
  )
}

function DetailsCard({ data, onChange }: { data: ProfileData; onChange: (p: ProfileData) => Promise<void> }) {
  const [name, setName] = useState(data.name)
  const [handle, setHandle] = useState(data.handle ?? '')
  const [bio, setBio] = useState(data.bio ?? '')
  const [busy, run] = useBusy()
  const changed = name !== data.name || handle !== (data.handle ?? '') || bio !== (data.bio ?? '')
  const save = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      const next = (await api.saveProfile({ name, handle, bio })).profile
      setHandle(next.handle ?? ''); setBio(next.bio ?? ''); setName(next.name)
      await onChange(next)
      toast.ok('Profile saved.')
    })
  }
  return (
    <Card title="Name and handle" note="The feed shows your handle, never your name. Links, phone numbers and tips are not allowed.">
      <form onSubmit={save} className="space-y-4">
        <Field label="Name"><input className={field} value={name} maxLength={80} required autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Handle" hint="3 to 20 letters, numbers or underscores. Leave it empty if you do not want one yet.">
          <div className="flex items-center rounded-md border border-line bg-sunk pl-3 text-sm">
            <span className="text-muted" aria-hidden>@</span>
            <input className="min-h-11 w-full bg-transparent px-1 py-2 outline-none" value={handle} maxLength={21} autoCapitalize="none" spellCheck={false}
              onChange={(e) => setHandle(e.target.value.replace(/^@/, '').toLowerCase())} />
          </div>
        </Field>
        <Field label="Bio" hint={`${bio.length}/${MAX_BIO}`}>
          <textarea className={`${field} min-h-20 resize-y`} value={bio} maxLength={MAX_BIO} onChange={(e) => setBio(e.target.value)} />
        </Field>
        <button className={`${btn} main-action border-transparent`} disabled={busy || !changed}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Card>
  )
}

function EmailCard({ data, onChange }: { data: ProfileData; onChange: (p: ProfileData) => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, run] = useBusy()
  const save = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      await onChange((await api.changeEmail({ email, password })).profile)
      setEmail(''); setPassword('')
      toast.ok('Email changed. Use the new one next time you log in.')
    })
  }
  return (
    <Card title="Email" note={`You log in with ${data.email}.`}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="New email"><input className={field} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Your password"><input className={field} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="sm:col-span-2"><button className={btn} disabled={busy || !email || !password}>{busy ? 'Changing…' : 'Change email'}</button></div>
      </form>
    </Card>
  )
}

function PasswordCard() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, run] = useBusy()
  const mismatch = again.length > 0 && again !== next
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (next !== again) return
    run(async () => {
      const r = await api.changePassword({ current, next })
      setCurrent(''); setNext(''); setAgain('')
      toast.ok(r.signedOut ? `Password changed. Signed out of ${r.signedOut} other ${r.signedOut === 1 ? 'device' : 'devices'}.` : 'Password changed.')
    })
  }
  return (
    <Card title="Password" note="Changing it signs you out everywhere else. This device stays signed in.">
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 sm:max-w-[calc(50%-.5rem)]">
          <Field label="Current password"><input className={field} type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        </div>
        <Field label="New password" hint="At least 8 characters."><input className={field} type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="New password again" hint={mismatch ? <span className="text-down">The two new passwords do not match.</span> : undefined}>
          <input className={field} type="password" required autoComplete="new-password" value={again} aria-invalid={mismatch} onChange={(e) => setAgain(e.target.value)} />
        </Field>
        <div className="sm:col-span-2"><button className={btn} disabled={busy || !current || next.length < 8 || next !== again}>{busy ? 'Changing…' : 'Change password'}</button></div>
      </form>
    </Card>
  )
}

function DeleteCard({ email, onDeleted }: { email: string; onDeleted: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [password, setPassword] = useState('')
  const [busy, run] = useBusy()
  const confirm = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      await api.deleteAccount({ email: typed, password })
      toast.ok('Your account is deleted.')
      await onDeleted()
    })
  }
  return (
    <Card title="Delete account" danger note="Removes your account, practice orders and holdings, scripts, API tokens, vault files and picture. This cannot be undone.">
      {!open ? <button type="button" className={`${btn} text-down`} onClick={() => setOpen(true)}>Delete my account…</button> : (
        <form onSubmit={confirm} className="grid gap-4 sm:grid-cols-2">
          <Field label={`Type ${email} to confirm`}><input className={field} type="email" required autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
          <Field label="Your password"><input className={field} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button className={`${btn} border-down bg-down text-white hover:bg-down`} disabled={busy || typed.trim().toLowerCase() !== email || !password}>{busy ? 'Deleting…' : 'Delete forever'}</button>
            <button type="button" className={btn} onClick={() => { setOpen(false); setTyped(''); setPassword('') }}>Cancel</button>
          </div>
        </form>
      )}
    </Card>
  )
}

function Toggle({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

function SocialCard({ handle }: { handle: string | null }) {
  const [s, setS] = useState<SocialSettings | null>(null)
  const [busy, run] = useBusy()
  useEffect(() => { api.social.settings().then((r) => setS(r.settings), () => {}) }, [handle])
  const save = (b: Partial<Omit<SocialSettings, 'handle'>>) => run(async () => {
    const next = (await api.social.saveSettings(b)).settings
    setS(next)
    if (b.on !== undefined) toast.ok(next.on ? 'Social mode is on. You can share runs to the feed.' : 'Social mode is off. Your posts and comments are hidden from everyone else.')
  })
  if (!s) return null
  return (
    <Card title="Social mode" note="Share backtests and practice results on the feed. Off by default. Turning it off hides all your posts at once.">
      <Toggle checked={s.on} disabled={busy || (!s.on && !handle)} onChange={(on) => save({ on })}>
        <span className="font-semibold">Show me on the feed</span>
        <span className="block text-xs text-muted">
          {handle ? <>Others will see <b>@{handle}</b>, your posts and comments. Never your name, email or cash, unless you tick “show cash” on a post.</> : 'Choose a handle above first.'}
        </span>
      </Toggle>
      <Toggle checked={s.showAvatar} disabled={busy} onChange={(showAvatar) => save({ showAvatar })}>Show my picture on the feed</Toggle>
      <Toggle checked={s.showBio} disabled={busy} onChange={(showBio) => save({ showBio })}>Show my bio on the feed</Toggle>
      {s.on && <Link to="/app/feed" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">Open the feed</Link>}
    </Card>
  )
}

function AiKeyCard() {
  const saved = loadAiKey()
  const [provider, setProvider] = useState(saved?.provider ?? 'groq')
  const [model, setModel] = useState(saved?.model ?? AI_PROVIDERS.groq.model)
  const [key, setKey] = useState(saved?.key ?? '')
  const [has, setHas] = useState(!!saved)
  const info = AI_PROVIDERS[provider]
  return (
    <Card title="AI helper (your own key)" note="Powers “Ask about this” on feed posts. Your key is kept on this device only. The server passes it on for one question and never saves it. No key, no AI; the feed works without it.">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault()
        saveAiKey({ provider, model: model.trim(), key: key.trim() })
        setHas(true); toast.ok('AI key saved on this device.')
      }}>
        <Field label="Provider" hint={<>{info.free ? 'Has a free tier. ' : 'Paid. '}<a className="text-accent underline" href={info.keys} target="_blank" rel="noreferrer">Get a key</a></>}>
          <select className={field} value={provider} onChange={(e) => { setProvider(e.target.value); setModel(AI_PROVIDERS[e.target.value].model) }}>
            {Object.entries(AI_PROVIDERS).map(([id, p]) => <option key={id} value={id}>{p.label}{p.free ? ' (free tier)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Model"><input className={field} value={model} onChange={(e) => setModel(e.target.value)} spellCheck={false} required /></Field>
        <Field label="API key"><input className={field} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} required /></Field>
        <div className="flex flex-wrap gap-2">
          <button className={`${btn} main-action border-transparent`} disabled={!key.trim() || !model.trim()}>Save on this device</button>
          {has && <button type="button" className={btn} onClick={() => { saveAiKey(null); setKey(''); setHas(false); toast.ok('Key removed from this device.') }}>Remove key</button>}
        </div>
      </form>
    </Card>
  )
}