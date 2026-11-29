// App installers offered by this server. They live outside the website and the Git repository, so a deployment
// never includes them by accident. A download appears only when its file exists.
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

export async function listDownloads() {
  const found: Partial<Record<Kind, { url: string; bytes: number }>> = {}
  for (const [kind, name] of Object.entries(FILES) as [Kind, string][]) {
    const info = await stat(join(folder(), name)).catch(() => null)
    if (info?.isFile()) found[kind] = { url: `/downloads/${name}`, bytes: info.size }
  }
  return found
}

/** Only the exact names above are ever read, so a request cannot reach any other file. */
export async function readDownload(name: string) {
  const type = Object.hasOwn(TYPES, name) ? TYPES[name] : undefined
  const data = type && await readFile(join(folder(), name)).catch(() => null)
  if (!type || !data) return null
  return new Response(new Uint8Array(data), {
    headers: {
      'Content-Type': type, 'Content-Length': String(data.length), 'Cache-Control': 'no-cache',
      'Content-Disposition': `attachment; filename="${name}"`, 'X-Content-Type-Options': 'nosniff',
    },
  })
}
