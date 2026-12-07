import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listDownloads, readDownload, setDownloadFetcher } from '../server/downloads'

const STORE = 'https://store.example.com'

async function withEnv(run: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'monify-downloads-'))
  const before = { folder: process.env.MONIFY_DOWNLOADS, url: process.env.MONIFY_DOWNLOADS_URL }
  process.env.MONIFY_DOWNLOADS = dir
  process.env.MONIFY_DOWNLOADS_URL = STORE
  try { await run(dir) } finally {
    setDownloadFetcher(null)
    for (const [key, value] of [['MONIFY_DOWNLOADS', before.folder], ['MONIFY_DOWNLOADS_URL', before.url]] as const) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await rm(dir, { recursive: true, force: true })
  }
}

test('downloads: a local file wins, the store fills the gaps, and the file is sent from this site', async () => {
  await withEnv(async (dir) => {
    await writeFile(join(dir, 'Monify-windows-setup.exe'), 'local')
    const asked: string[] = []
    setDownloadFetcher((async (url: string, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${url}`)
      if (!url.endsWith('/Monify-android.apk')) return new Response(null, { status: 404 })
      return new Response(init?.method === 'HEAD' ? null : 'apk-bytes', { headers: { 'content-length': '9' } })
    }) as typeof fetch)
    assert.deepEqual(await listDownloads(), {
      windows: { url: '/downloads/Monify-windows-setup.exe', bytes: 5 },
      android: { url: '/downloads/Monify-android.apk', bytes: 9 },
    })
    await listDownloads() // sizes are remembered: no second HEAD
    assert.equal(asked.filter((a) => a === `HEAD ${STORE}/Monify-android.apk`).length, 1)
    assert.ok(!asked.some((a) => a.includes('windows'))) // the local file was enough

    const apk = (await readDownload('Monify-android.apk'))!
    assert.equal(await apk.text(), 'apk-bytes')
    assert.equal(apk.headers.get('Content-Disposition'), 'attachment; filename="Monify-android.apk"')
    assert.equal(apk.headers.get('Content-Type'), 'application/vnd.android.package-archive')
    assert.equal(await (await readDownload('Monify-windows-setup.exe'))!.text(), 'local')
    assert.equal(await readDownload('Monify-mac.dmg'), null)
    assert.equal(await readDownload('../secret'), null)
    assert.ok(!asked.some((a) => a.includes('secret')))
  })
})

test('downloads: an unreachable store or a store switched off offers nothing', async () => {
  await withEnv(async () => {
    setDownloadFetcher((async () => { throw new Error('offline') }) as typeof fetch)
    assert.deepEqual(await listDownloads(), {})
    assert.equal(await readDownload('Monify-android.apk'), null)
    process.env.MONIFY_DOWNLOADS_URL = 'off'
    setDownloadFetcher((async () => { throw new Error('should not be asked') }) as typeof fetch)
    assert.deepEqual(await listDownloads(), {})
    process.env.MONIFY_DOWNLOADS_URL = 'http://plain.example.com'
    assert.deepEqual(await listDownloads(), {})
  })
})
