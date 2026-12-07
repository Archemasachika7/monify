import { useEffect, useState } from 'react'
import { browserWallet, openFile, publishArchive, readChain, sealFile } from '../../lib/vault'
import { CHAIN_LIMIT, MAX_ARCHIVE } from '../../lib/vaultFormat'

type Entry = { digest: string; bytes: number; created_at: string }
const btn = 'rounded-md border border-line bg-panel px-3 py-2 text-sm font-semibold hover:bg-sunk disabled:opacity-50'
const field = 'block min-h-11 w-full rounded-md border border-line bg-sunk px-3 py-2 text-sm'
const card = 'space-y-4 rounded-xl border border-line bg-panel p-4 sm:p-5'
const size = (bytes: number) => bytes < 1024 ? bytes + ' B' : bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KiB' : (bytes / 1048576).toFixed(2) + ' MiB'

async function request(path = '', options?: RequestInit) {
  const res = await fetch('/api/vault' + path, { cache: 'no-store', ...options })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Vault request failed (' + res.status + ').')
  return res
}
const list = async (): Promise<Entry[]> => (await (await request()).json()).items
const getBytes = async (digest: string) => new Uint8Array(await (await request('/' + digest)).arrayBuffer())
async function download(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const file = new Blob([bytes], { type: 'application/octet-stream' })
  const capacitor = (window as Window & { Capacitor?: { getPlatform?: () => string; isPluginAvailable?: (name: string) => boolean;
    Plugins?: { MonifyFiles?: { save(options: { name: string; data: string }): Promise<void> } } } }).Capacitor
  if (capacitor?.getPlatform?.() === 'android') {
    const exporter = capacitor.Plugins?.MonifyFiles
    if (!exporter || !capacitor.isPluginAvailable?.('MonifyFiles')) throw new Error('Install the current Rust APK to save a file to your phone.')
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(new Error('Cannot prepare this file for saving.'))
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.readAsDataURL(file)
    })
    await exporter.save({ name, data })
    return
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = name
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export function Vault() {
  const [items, setItems] = useState<Entry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [phrase, setPhrase] = useState('')
  const [source, setSource] = useState<File | null>(null)
  const [hash, setHash] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => {
    let active = true
    list().then(rows => { if (active) { setItems(rows); setLoaded(true) } })
      .catch((e: Error) => { if (active) setStatus(e.message) })
    return () => { active = false }
  }, [])
  async function act(job: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    setStatus('Working…')
    try { setStatus(await job()) } catch (e) { setStatus(e instanceof Error ? e.message : 'The action could not finish.') }
    finally { setBusy(false) }
  }
  async function save(snapshot: boolean) {
    const file = snapshot ? null : source
    if (!snapshot && !file) throw new Error('Choose a file first.')
    if (file && file.size > MAX_ARCHIVE) throw new Error('Choose a file smaller than 4 MiB.')
    const name = file?.name ?? ('monify-account-' + new Date().toISOString().slice(0, 10) + '.json')
    const data = new Uint8Array(file ? await file.arrayBuffer() : await (await request('/snapshot')).arrayBuffer())
    const bytes = await sealFile(name, data, phrase)
    await request('', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes })
    setItems(await list())
    setLoaded(true)
    return 'Encrypted and saved to your vault.'
  }
  async function recover(bytes: Uint8Array) {
    const file = await openFile(bytes, phrase)
    await download(file.data, file.name)
    return 'Recovered ' + file.name + '.'
  }
  async function publish(item: Entry, full: boolean) {
    const label = full ? 'the encrypted file' : 'the archive checksum'
    if (!window.confirm('Publish ' + label + ' with your wallet address on the public Sepolia testnet? The record cannot be erased by KellyOS. Your wallet will show the test ETH fee.')) return 'Cancelled.'
    const wallet = browserWallet()
    const sent = await publishArchive(wallet, item.digest, full ? await getBytes(item.digest) : undefined)
    setHash(sent)
    return 'Submitted. Keep the transaction hash below to look it up after confirmation.'
  }
  return <div className="mx-auto max-w-4xl space-y-5">
    <header><h1 className="page-title">Personal vault</h1>
      <p className="mt-1 text-sm text-muted">Save private files and snapshots of your practice account.</p></header>
    <fieldset disabled={busy} className={card}>
      <label className="block space-y-1 text-sm font-semibold"><span>Vault passphrase</span>
        <input className={field} type="password" autoComplete="off" value={phrase} onChange={e => setPhrase(e.target.value)} /></label>
      <p className="text-sm text-muted">Use at least 12 characters and keep a copy of your passphrase. KellyOS cannot reset it or decrypt your archives.</p>
      <label className="block space-y-1 text-sm font-semibold"><span>File or downloaded .monify archive</span>
        <input className={field} type="file" onChange={e => setSource(e.target.files?.[0] ?? null)} /></label>
      <div className="flex flex-wrap gap-2">
        <button className={btn} disabled={!source || phrase.length < 12} onClick={() => act(() => save(false))}>Encrypt and save file</button>
        <button className={btn} disabled={!source || !phrase} onClick={() => act(async () => {
          if (!source || source.size > MAX_ARCHIVE) throw new Error('Choose a KellyOS archive up to 4 MiB.')
          return recover(new Uint8Array(await source.arrayBuffer()))
        })}>Recover local archive</button>
        <button className={btn} disabled={phrase.length < 12} onClick={() => act(() => save(true))}>Back up practice account</button>
      </div>
      <p className="text-xs text-muted">A snapshot includes cash balances, holdings, orders, watchlist and scripts. Recovering a snapshot downloads a JSON file.</p>
    </fieldset>
    <p role="status" aria-live="polite" className="break-words text-sm font-semibold">{status}</p>
    <section className={card}><h2 className="text-xl font-semibold">Saved archives</h2>
      <p className="text-sm text-muted">{loaded ? size(items.reduce((n, item) => n + item.bytes, 0)) + ' used. ' : ''}64 MiB per account, up to 128 archives and 4 MiB per archive. Filenames are encrypted.</p>
      {loaded && !items.length && <p className="text-sm">Your vault is empty.</p>}
      {items.map(item => <fieldset key={item.digest} disabled={busy} className="space-y-2 border-t border-line pt-3">
        <p className="text-sm"><strong>{new Date(item.created_at).toLocaleString()}</strong> · {size(item.bytes)} · <code>{item.digest.slice(0, 12)}</code></p>
        <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={!phrase} onClick={() => act(async () => recover(await getBytes(item.digest)))}>Recover file</button>
          <button className={btn} onClick={() => act(async () => { await download(await getBytes(item.digest), item.digest + '.monify'); return 'Encrypted archive exported.' })}>Download encrypted</button>
          <button className={btn} onClick={() => act(() => publish(item, false))}>Record checksum</button>
          <button className={btn} disabled={item.bytes > CHAIN_LIMIT} onClick={() => act(() => publish(item, true))}>Save on Sepolia</button>
          <button className={btn} onClick={() => act(async () => {
            if (!window.confirm('Delete this server copy from your vault?')) return 'Cancelled.'
            await request('/' + item.digest, { method: 'DELETE' })
            setItems(previous => previous.filter(row => row.digest !== item.digest))
            return 'Deleted the server copy.'
          })}>Delete</button>
        </div></fieldset>)}
    </section>
    <fieldset disabled={busy} className={card}><h2 className="text-xl font-semibold">Sepolia testnet</h2>
      <p className="text-sm text-muted">A browser wallet can record a checksum or publish a full encrypted archive up to 16 KiB. Transactions are public and use test ETH. Keep an independent copy for long-term storage.</p>
      <label className="block space-y-1 text-sm font-semibold"><span>Transaction hash</span><input className={field} value={hash} onChange={e => setHash(e.target.value.trim())} spellCheck={false} placeholder="0x…" /></label>
      <button className={btn} disabled={!hash} onClick={() => act(async () => {
        const record = await readChain(browserWallet(), hash)
        if (record.bytes) {
          if (phrase) return recover(record.bytes)
          await download(record.bytes, hash + '.monify')
          return 'Encrypted archive recovered from Sepolia.'
        }
        return items.some(item => item.digest === record.digest) ? 'The on-chain checksum matches an archive in this vault.' : 'Recorded checksum: ' + record.digest + '. No matching archive in this vault.'
      })}>Look up transaction</button>
    </fieldset>
  </div>
}
