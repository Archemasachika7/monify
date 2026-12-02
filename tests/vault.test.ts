import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { closeDb, db, initDb } from '../server/db'
import { app } from '../server/index'
import { openFile, publishArchive, readChain, sealFile, type VaultWallet } from '../src/lib/vault'
import { MAX_ARCHIVE } from '../src/lib/vaultFormat'

const folder = mkdtempSync(join(tmpdir(), 'monify-vault-'))
const phrase = 'a unique test passphrase'
const plain = new TextEncoder().encode('private contents')
const sum = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

before(async () => {
  delete process.env.DATABASE_URL
  process.env.PGLITE_DIR = join(folder, 'db')
  await initDb()
})
after(async () => {
  await closeDb()
  assert.equal(dirname(resolve(folder)), resolve(tmpdir()))
  rmSync(folder, { recursive: true, force: true })
})

test('encryption conceals filenames, authenticates data and uses a different salt and nonce per save', async () => {
  const file = await sealFile('résultats.txt', plain, phrase)
  assert.equal(Buffer.from(file).includes(Buffer.from('résultats')), false)
  assert.deepEqual(await openFile(file, phrase), { name: 'résultats.txt', data: plain })
  assert.notDeepEqual(file, await sealFile('résultats.txt', plain, phrase))
  await assert.rejects(openFile(file, 'different passphrase'), /intact/)
  file[file.length - 1] ^= 1
  await assert.rejects(openFile(file, phrase), /intact/)
  await assert.rejects(sealFile('large', new Uint8Array(MAX_ARCHIVE), phrase), /4 MiB/)
})

async function signup(name: string) {
  const res = await app.request('/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email: name + '@example.test', password: 'test-account-password' }) })
  assert.equal(res.status, 200)
  return res.headers.get('set-cookie')!.split(';')[0]
}

test('authenticated accounts can back up, retrieve and delete only their own archives', async () => {
  const alice = await signup('alice')
  const bob = await signup('bob')
  const bytes = await sealFile('journal.txt', plain, phrase)
  const get = (suffix: string, cookie: string, method = 'GET') => app.request('/api/vault' + suffix, { method, headers: { Cookie: cookie } })
  assert.equal((await get('', '')).status, 401)
  const post = (payload: Uint8Array<ArrayBuffer>) => app.request('/api/vault', {
    method: 'POST', headers: { Cookie: alice, 'Content-Type': 'application/octet-stream' }, body: payload,
  })
  assert.equal((await post(plain)).status, 400)
  const stored = await post(bytes)
  assert.equal(stored.status, 200)
  const digest = (await stored.json()).digest
  assert.equal(digest, sum(bytes))
  assert.equal((await post(bytes)).status, 200)
  assert.equal((await (await get('', alice)).json()).items.length, 1)
  assert.equal((await (await get('', bob)).json()).items.length, 0)
  assert.equal((await get('/' + digest, bob)).status, 404)
  assert.equal((await get('/' + digest, bob, 'DELETE')).status, 404)
  const file = await get('/' + digest, alice)
  assert.equal(file.headers.get('cache-control'), 'no-store')
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes)
  await db("INSERT INTO scripts (user_id,name,code,symbol) SELECT id, 'owner only', 'private script', 'TEST' FROM users WHERE name='alice'")
  const backup = await (await get('/snapshot', alice)).json()
  assert.deepEqual(Object.keys(backup).sort(), ['accounts', 'exported_at', 'holdings', 'orders', 'scripts', 'version', 'watchlist'])
  assert.equal(backup.accounts.length, 2)
  assert.equal(backup.scripts[0].code, 'private script')
  assert.equal('user_id' in backup.scripts[0], false)
  assert.deepEqual((await (await get('/snapshot', bob)).json()).scripts, [])
  assert.equal((await get('/' + digest, alice, 'DELETE')).status, 200)
  assert.equal((await get('/' + digest, alice)).status, 404)
})

test('wallet round trip uses only Sepolia, a self-addressed transfer and an explicit wallet request', async () => {
  const file = await sealFile('t.txt', plain, phrase)
  const digest = sum(file)
  const hash = '0x' + '12'.repeat(32)
  const address = '0x' + 'ab'.repeat(20)
  let chain = '0x1'
  let data = ''
  let confirmed = true
  const wallet: VaultWallet = { async request({ method, params }) {
    switch (method) {
      case 'eth_chainId': return chain
      case 'eth_requestAccounts': return [address]
      case 'eth_sendTransaction': {
        const tx = params![0] as { from: string; to: string; value: string; data: string; chainId: string }
        assert.equal(tx.from, address); assert.equal(tx.to, address); assert.equal(tx.chainId, chain); assert.equal(tx.value, '0x0')
        data = tx.data
        return hash
      }
      case 'eth_getTransactionByHash': return { hash, input: data, from: address, to: address, blockHash: 'block' }
      case 'eth_getTransactionReceipt': return { status: confirmed ? '0x1' : '0x0', blockHash: 'block' }
      default: throw Error('Unexpected RPC')
    }
  } }
  await assert.rejects(publishArchive(wallet, digest, file), /Sepolia/)
  assert.equal(data, '')
  chain = '0xaa36a7'
  assert.equal(await publishArchive(wallet, digest, file), hash)
  assert.deepEqual((await readChain(wallet, hash)).bytes, file)
  assert.equal(await publishArchive(wallet, digest), hash)
  assert.equal((await readChain(wallet, hash)).digest, digest)
  confirmed = false
  await assert.rejects(readChain(wallet, hash), /confirmed/)
})
