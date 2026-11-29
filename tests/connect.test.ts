import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guides } from '../src/lib/connect'
import { detectDevice, parseRelease, releaseRepo } from '../src/lib/releases'

const ORIGIN = 'https://monify.example'
const REPO = 'owner/monify'
const asset = (name: string, url = `https://github.com/${REPO}/releases/download/v1.0.0/${name}`) => ({ name, size: 4_210_000, browser_download_url: url })

test('setup steps use this site, valid JSON and no real token', () => {
  const all = guides(ORIGIN)
  assert.equal(new Set(all.map((guide) => guide.id)).size, all.length)
  for (const guide of all) {
    const code = guide.steps.map((step) => step.code ?? '').join('\n')
    assert.ok(code.includes(ORIGIN), `${guide.id} should use this site's address`)
    assert.doesNotMatch(code, /mfy_/)
    for (const step of guide.steps) if (step.code?.startsWith('{')) assert.ok(JSON.parse(step.code))
  }
  const config = (id: string) => JSON.parse(all.find((guide) => guide.id === id)!.steps.find((step) => step.code?.startsWith('{'))!.code!)
  assert.equal(config('claude').mcpServers.monify.url, `${ORIGIN}/mcp`)
  assert.equal(config('gemini').mcpServers.monify.httpUrl, `${ORIGIN}/mcp`)
  assert.equal(config('vscode').inputs[0].password, true)
})

test('only real release files from the chosen repository become downloads', () => {
  const release = parseRelease({ tag_name: 'v1.0.0', assets: [
    asset('Monify-windows-setup.exe'),
    asset('Monify-android.apk', 'https://github.com/attacker/monify/releases/download/v1/Monify-android.apk'),
    asset('Monify-mac.dmg', 'javascript:alert(1)'), asset('notes.txt'), null,
  ] }, REPO)
  assert.deepEqual(Object.keys(release!.files), ['windows'])
  assert.equal(release!.files.windows!.mb, 4.2)
  assert.deepEqual(parseRelease({ tag_name: 'v1.0.0', assets: [] }, REPO)!.files, {})
  for (const bad of [null, {}, { tag_name: 'v1' }, { assets: [] }, 'text']) assert.equal(parseRelease(bad, REPO), null)
})

test('release repository names are checked', () => {
  assert.equal(releaseRepo(REPO), REPO)
  for (const bad of [undefined, '', 'owner', 'a/b/c', '../x/y', 'https://github.com/a/b', 'a/b?x']) assert.equal(releaseRepo(bad), null)
})

test('devices are recognised, including iPads that identify as Macs', () => {
  assert.equal(detectDevice('Mozilla/5.0 (Windows NT 10.0)'), 'windows')
  assert.equal(detectDevice('Mozilla/5.0 (Linux; Android 16)'), 'android')
  assert.equal(detectDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)'), 'ios')
  assert.equal(detectDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0), 'mac')
  assert.equal(detectDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5), 'ios')
  assert.equal(detectDevice('Mozilla/5.0 (X11; Linux x86_64)'), 'other')
})
