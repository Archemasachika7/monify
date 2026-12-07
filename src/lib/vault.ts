import { CHAIN_LIMIT, HEADER, isArchive, MAX_ARCHIVE, VAULT_MAGIC } from './vaultFormat'

const utf8 = new TextEncoder()
const proofPrefix = '4d4f4e4950524631' // MONIPRF1
const sepolia = '0xaa36a7'

function cryptoApi() {
  if (!globalThis.crypto?.subtle) throw new Error('Open KellyOS on localhost or HTTPS to use encryption.')
  return globalThis.crypto
}

async function keyFor(phrase: string, salt: Uint8Array<ArrayBuffer>) {
  const subtle = cryptoApi().subtle
  const material = await subtle.importKey('raw', utf8.encode(phrase), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function sealFile(name: string, data: Uint8Array, phrase: string) {
  if (phrase.length < 12) throw new Error('Choose a passphrase of at least 12 characters.')
  const filename = utf8.encode(name)
  if (!filename.length || filename.length > 1024) throw new Error('Choose a shorter filename.')
  const length = 2 + filename.length + data.length
  if (HEADER + length + 16 > MAX_ARCHIVE) throw new Error('The encrypted archive must fit within 4 MiB.')
  const header = cryptoApi().getRandomValues(new Uint8Array(HEADER))
  header.set(VAULT_MAGIC)
  const plain = new Uint8Array(length)
  new DataView(plain.buffer).setUint16(0, filename.length)
  plain.set(filename, 2)
  plain.set(data, 2 + filename.length)
  const key = await keyFor(phrase, header.slice(8, 24))
  const encrypted = await cryptoApi().subtle.encrypt({ name: 'AES-GCM', iv: header.slice(24), additionalData: header }, key, plain)
  const out = new Uint8Array(HEADER + encrypted.byteLength)
  out.set(header)
  out.set(new Uint8Array(encrypted), HEADER)
  return out
}

export async function openFile(bytes: Uint8Array, phrase: string) {
  if (!isArchive(bytes)) throw new Error('Choose a valid KellyOS encrypted archive.')
  const header = bytes.slice(0, HEADER)
  const key = await keyFor(phrase, header.slice(8, 24))
  let plain: ArrayBuffer
  try {
    plain = await cryptoApi().subtle.decrypt({ name: 'AES-GCM', iv: header.slice(24), additionalData: header }, key, bytes.slice(HEADER))
  } catch { throw new Error('Check your passphrase and that the archive is intact.') }
  const offset = 2 + new DataView(plain).getUint16(0)
  if (offset <= 2 || offset > plain.byteLength) throw new Error('Invalid file header.')
  const original = new TextDecoder().decode(plain.slice(2, offset))
  const name = Array.from(original, c => c.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(c) ? '_' : c).join('')
  return { name: name.replace(/^\.+|[. ]+$/g, '') || 'recovered-file', data: new Uint8Array(plain.slice(offset)) }
}

export interface VaultWallet { request(args: { method: string; params?: unknown[] }): Promise<unknown> }
export function browserWallet(): VaultWallet {
  const wallet = (window as Window & { ethereum?: VaultWallet }).ethereum
  if (!wallet?.request) throw new Error('Open this page in a browser with an Ethereum wallet and select Sepolia.')
  return wallet
}
async function checkChain(wallet: VaultWallet) {
  if (await wallet.request({ method: 'eth_chainId' }) !== sepolia) throw new Error('Select Ethereum Sepolia in your wallet.')
}
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const txHash = (s: unknown): s is string => typeof s === 'string' && /^0x[0-9a-f]{64}$/i.test(s)

export async function publishArchive(wallet: VaultWallet, digest: string, bytes?: Uint8Array) {
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error('Invalid archive checksum.')
  if (bytes && (!isArchive(bytes) || bytes.length > CHAIN_LIMIT)) throw new Error('On-chain copies must fit within 16 KiB.')
  if (bytes && hex(new Uint8Array(await cryptoApi().subtle.digest('SHA-256', bytes.slice()))) !== digest) throw new Error('Archive checksum mismatch.')
  await checkChain(wallet)
  const accounts = await wallet.request({ method: 'eth_requestAccounts' })
  const from = Array.isArray(accounts) && accounts[0]
  if (typeof from !== 'string' || !/^0x[0-9a-f]{40}$/i.test(from)) throw new Error('Choose a wallet address.')
  await checkChain(wallet)
  const data = '0x' + (bytes ? hex(bytes) : proofPrefix + digest)
  const hash = await wallet.request({ method: 'eth_sendTransaction', params: [{ chainId: sepolia, from, to: from, value: '0x0', data }] })
  if (!txHash(hash)) throw new Error('The wallet did not return a transaction hash.')
  return hash
}

export async function readChain(wallet: VaultWallet, hash: string) {
  if (!txHash(hash)) throw new Error('Enter a valid Sepolia transaction hash.')
  await checkChain(wallet)
  const tx = await wallet.request({ method: 'eth_getTransactionByHash', params: [hash] }) as
    { input?: string; from?: string; to?: string; blockHash?: string; hash?: string } | null
  if (!tx?.blockHash) throw new Error('The transaction is missing or still pending.')
  if (tx.hash?.toLowerCase() !== hash.toLowerCase() || !tx.from || tx.from.toLowerCase() !== tx.to?.toLowerCase()) throw new Error('This is not a KellyOS self-transfer.')
  const receipt = await wallet.request({ method: 'eth_getTransactionReceipt', params: [hash] }) as { status?: string; blockHash?: string } | null
  if (receipt?.status !== '0x1' || receipt.blockHash !== tx.blockHash) throw new Error('The transaction has not confirmed successfully.')
  const input = tx.input?.toLowerCase() ?? ''
  if (input.length === 82 && input.startsWith('0x' + proofPrefix) && /^[0-9a-f]{64}$/.test(input.slice(18))) return { digest: input.slice(18) }
  if (input.length > 2 + CHAIN_LIMIT * 2 || !/^0x(?:[0-9a-f]{2})+$/.test(input)) throw new Error('Unrecognized archive.')
  const bytes = Uint8Array.from(input.slice(2).match(/../g)!, b => parseInt(b, 16))
  if (!isArchive(bytes)) throw new Error('This transaction does not contain a KellyOS archive.')
  return { bytes }
}
