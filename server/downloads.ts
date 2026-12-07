// App installers offered by this server. They live outside the website and the Git repository, so a deployment
// never includes them by accident. A download appears only when its file exists.
//
// Where the files come from, in order:
// 1. the local downloads folder (`MONIFY_DOWNLOADS`, default `./.data/downloads`), for local use;
// 2. a public file store (`MONIFY_DOWNLOADS_URL`, default the KellyOS Vercel Blob store). The live host caps an
//    upload at 28 MB, so the installers cannot ship with the site. The server fetches them from the store and
//    sends them on, so people still download from this site's own `/downloads/…` address.
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

const FILES = {
  windows: 'Monify-windows-setup.exe',
  android: 'Monify-android.apk',
  mac: 'Monify-mac.dmg',
} as const
type Kind = keyof typeof FILES

const TYPES: Record<string, string> = {
  [FILES.windows]: 'application/vnd.microsoft.portable-executable',
  [FILES.android]: 'application/vnd.android.package-archive',
  [FILES.mac]: 'application/x-apple-diskimage',
}
const folder = () => process.env.MONIFY_DOWNLOADS ?? './.data/downloads'
const STORE = 'https://ikijc8d5br6hi4fr.public.blob.vercel-storage.com'
/** The store's address, or null when it is switched off with MONIFY_DOWNLOADS_URL=off. Only https is accepted. */
const store = () => {
  const value = (process.env.MONIFY_DOWNLOADS_URL ?? STORE).trim().replace(/\/+$/, '')
  return /^https:\/\/[a-z0-9.-]+$/i.test(value) ? value : null
}

type Fetcher = typeof fetch
let fetcher: Fetcher = (...args) => fetch(...args)
/** For tests only. */
export function setDownloadFetcher(next: Fetcher | null) { fetcher = next ?? ((...args) => fetch(...args)); sizes.clear() }

// File sizes in the store, so the landing page does not ask the store on every visit.
const FOUND_FOR = 10 * 60_000, MISSING_FOR = 60_000
const sizes = new Map<string, { bytes: number | null; at: number }>()

async function remoteSize(name: string): Promise<number | null> {
  const base = store()
  if (!base) return null
  const key = `${base}/${name}`
  const held = sizes.get(key)
  if (held && Date.now() - held.at < (held.bytes === null ? MISSING_FOR : FOUND_FOR)) return held.bytes
  let bytes: number | null = null
  try {
    const response = await fetcher(key, { method: 'HEAD', signal: AbortSignal.timeout(5000) })
    const length = Number(response.headers.get('content-length'))
    if (response.ok && Number.isFinite(length) && length > 0) bytes = length
  } catch { /* the store is unreachable: offer no download */ }
  sizes.set(key, { bytes, at: Date.now() })
  return bytes
}

async function localSize(name: string) {
  const info = await stat(join(folder(), name)).catch(() => null)
  return info?.isFile() ? info.size : null
}

export async function listDownloads() {
  const found: Partial<Record<Kind, { url: string; bytes: number }>> = {}
  await Promise.all((Object.entries(FILES) as [Kind, string][]).map(async ([kind, name]) => {
    const bytes = await localSize(name) ?? await remoteSize(name)
    if (bytes !== null) found[kind] = { url: `/downloads/${name}`, bytes }
  }))
  return found
}

const headers = (name: string, length: number) => ({
  'Content-Type': TYPES[name], 'Content-Length': String(length), 'Cache-Control': 'no-cache',
  'Content-Disposition': `attachment; filename="${name}"`, 'X-Content-Type-Options': 'nosniff',
})

/** Only the exact names above are ever read, so a request cannot reach any other file. */
export async function readDownload(name: string) {
  if (!Object.hasOwn(TYPES, name)) return null
  const data = await readFile(join(folder(), name)).catch(() => null)
  if (data) return new Response(new Uint8Array(data), { headers: headers(name, data.length) })
  const base = store()
  if (!base) return null
  const response = await fetcher(`${base}/${name}`).catch(() => null)
  const length = Number(response?.headers.get('content-length'))
  if (!response?.ok || !response.body || !Number.isFinite(length) || length <= 0) return null
  return new Response(response.body, { headers: headers(name, length) })
}
