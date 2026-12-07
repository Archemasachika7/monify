import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listDownloads, readDownload } from '../server/downloads'

test('downloads: a whole file is served, pieces are joined in order, and other names are refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'monify-downloads-'))
  const before = process.env.MONIFY_DOWNLOADS
  process.env.MONIFY_DOWNLOADS = dir
  try {
    await writeFile(join(dir, 'Monify-windows-setup.exe'), 'whole')
    await writeFile(join(dir, 'Monify-android.apk.part1'), 'abc')
    await writeFile(join(dir, 'Monify-android.apk.part2'), 'def')
    await writeFile(join(dir, 'Monify-android.apk.part4'), 'skipped: part3 is missing')
    const list = await listDownloads()
    assert.deepEqual(list, {
      windows: { url: '/downloads/Monify-windows-setup.exe', bytes: 5 },
      android: { url: '/downloads/Monify-android.apk', bytes: 6 },
    })
    const apk = await readDownload('Monify-android.apk')
    assert.equal(await apk!.text(), 'abcdef')
    assert.equal(apk!.headers.get('Content-Length'), '6')
    assert.equal(await (await readDownload('Monify-windows-setup.exe'))!.text(), 'whole')
    assert.equal(await readDownload('Monify-android.apk.part1'), null)
    assert.equal(await readDownload('Monify-mac.dmg'), null)
  } finally {
    if (before === undefined) delete process.env.MONIFY_DOWNLOADS
    else process.env.MONIFY_DOWNLOADS = before
    await rm(dir, { recursive: true, force: true })
  }
})
