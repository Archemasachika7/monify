// App installers offered by this server. They live outside the website and the Git repository, so a deployment
// never includes them by accident. A download appears only when its file exists.
//
// A host may cap the size of one file (Antideploy allows 28 MB). An installer can then be shipped in numbered
// pieces, `Monify-android.apk.part1`, `.part2`, …, made with `split`. The server joins them in order and sends
// one file, so the person downloading never sees the pieces.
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
const MAX_PARTS = 20

/** The files that make up one installer: the whole file if it is there, otherwise its pieces from part1 on. */
async function pieces(name: string) {
  const size = async (path: string) => {
    const info = await stat(path).catch(() => null)
    return info?.isFile() ? info.size : null
  }
  const whole = join(folder(), name)
  const bytes = await size(whole)
  if (bytes !== null) return [{ path: whole, bytes }]
  const parts: { path: string; bytes: number }[] = []
  for (let i = 1; i <= MAX_PARTS; i++) {
    const path = join(folder(), `${name}.part${i}`)
    const partBytes = await size(path)
    if (partBytes === null) break
    parts.push({ path, bytes: partBytes })
  }
  return parts
}

export async function listDownloads() {
  const found: Partial<Record<Kind, { url: string; bytes: number }>> = {}
  for (const [kind, name] of Object.entries(FILES) as [Kind, string][]) {
    const files = await pieces(name)
    if (files.length) found[kind] = { url: `/downloads/${name}`, bytes: files.reduce((sum, f) => sum + f.bytes, 0) }
  }
  return found
}

/** Only the exact names above are ever read, so a request cannot reach any other file. */
export async function readDownload(name: string) {
  const type = Object.hasOwn(TYPES, name) ? TYPES[name] : undefined
  if (!type) return null
  const files = await pieces(name)
  if (!files.length) return null
  const chunks = await Promise.all(files.map((f) => readFile(f.path).catch(() => null)))
  if (chunks.some((c) => !c)) return null
  const data = Buffer.concat(chunks as Buffer[])
  return new Response(new Uint8Array(data), {
    headers: {
      'Content-Type': type, 'Content-Length': String(data.length), 'Cache-Control': 'no-cache',
      'Content-Disposition': `attachment; filename="${name}"`, 'X-Content-Type-Options': 'nosniff',
    },
  })
}
