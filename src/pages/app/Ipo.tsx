import { motion } from 'motion/react'
import { ExternalLink, Info, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { estimate, type IpoInput } from '../../lib/gmp'
import { fmt, fmtSigned, pct, tone } from '../../lib/money'
import { EASE, rise, stagger } from '../../lib/motion'
import { toast } from '../../components/app/Toast'

const KEY = 'monify.ipo.saved'
interface Saved { name: string; at: string; input: IpoInput; gainPct: number; gmp: number }

const EMPTY: IpoInput = { price: 250, lot: 60, sizeCr: 800, sme: false, qib: 50, nii: 40, retail: 10, mood1m: 0 }
const SIGNAL = { Strong: 'bg-up-soft text-up', Moderate: 'bg-accent-soft text-accent', Weak: 'bg-warn-soft text-warn', Risky: 'bg-down-soft text-down' }

export function Ipo() {
  const [name, setName] = useState('')
  const [inp, setInp] = useState<IpoInput>(EMPTY)
  const [heard, setHeard] = useState('')
  const [saved, setSaved] = useState<Saved[]>(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } })

  // Market mood: NIFTY 50's last-month move, pulled live.
  useEffect(() => {
    api.chart('^NSEI', '1M').then(({ bars }) => {
      if (bars.length > 1) setInp((i) => ({ ...i, mood1m: Math.round(((bars[bars.length - 1].close - bars[0].close) / bars[0].close) * 1000) / 10 }))
    }).catch(() => {})
  }, [])

  const est = useMemo(() => estimate(inp), [inp])
  const set = (k: keyof IpoInput) => (v: string) => setInp((i) => ({ ...i, [k]: k === 'sme' ? v === 'true' : Math.max(0, Number(v) || 0) }))
  const heardN = Number(heard)
  const maxAbs = Math.max(...est.factors.map((f) => Math.abs(f.value)), 1)

  const save = () => {
    const s: Saved = { name: name.trim() || 'Untitled IPO', at: new Date().toISOString(), input: inp, gainPct: est.gainPct, gmp: est.gmp }
    const next = [s, ...saved].slice(0, 30)
    setSaved(next); localStorage.setItem(KEY, JSON.stringify(next)); toast.ok('Estimate saved on this device.')
  }
  const drop = (i: number) => { const next = saved.filter((_, k) => k !== i); setSaved(next); localStorage.setItem(KEY, JSON.stringify(next)) }

  return (
    <motion.div variants={stagger(3, 0.06)} initial="hidden" animate="show" className="space-y-4">
      <motion.div variants={rise}>
        <h1 className="font-display text-3xl font-semibold">IPO GMP estimator</h1>
        <p className="text-sm text-muted">Enter the live subscription numbers for an IPO and get an estimated listing gain and grey market premium. Free, no sign-up needed beyond your demo account.</p>
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <motion.section variants={rise} className="card p-4">
          <label className="block">
            <span className="text-xs text-muted">IPO name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. ABC Industries"
              className="mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent" />
          </label>

          <h2 className="mt-5 text-sm font-semibold">Issue details</h2>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Num label="Price band (upper) ₹" v={inp.price} on={set('price')} />
            <Num label="Lot size (shares)" v={inp.lot} on={set('lot')} />
            <Num label="Issue size ₹ Cr" v={inp.sizeCr} on={set('sizeCr')} />
            <label className="block">
              <span className="text-xs text-muted">Board</span>
              <select value={String(inp.sme)} onChange={(e) => set('sme')(e.target.value)} className="mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm">
                <option value="false">Mainboard</option><option value="true">SME</option>
              </select>
            </label>
          </div>

          <h2 className="mt-5 text-sm font-semibold">Subscription (times)</h2>
          <p className="text-xs text-muted">Use the latest numbers from NSE/BSE. Final-day numbers give the best estimate.</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Num label="QIB" v={inp.qib} on={set('qib')} step={0.01} />
            <Num label="NII / HNI" v={inp.nii} on={set('nii')} step={0.01} />
            <Num label="Retail" v={inp.retail} on={set('retail')} step={0.01} />
            <Num label="NIFTY 1M % (auto)" v={inp.mood1m} on={(v) => setInp((i) => ({ ...i, mood1m: Number(v) || 0 }))} step={0.1} />
          </div>

          <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4">
            <label className="block w-48">
              <span className="text-xs text-muted">GMP you heard (₹, optional)</span>
              <input inputMode="decimal" value={heard} onChange={(e) => setHeard(e.target.value.replace(/[^0-9.-]/g, ''))}
                className="num mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent" />
            </label>
            <button onClick={save} className="rounded-md border border-line px-4 py-2 text-sm font-semibold hover:bg-sunk">Save estimate</button>
            <a href="https://www.nseindia.com/market-data/all-upcoming-issues-ipo" target="_blank" rel="noreferrer"
              className="ml-auto flex items-center gap-1 text-sm font-semibold text-accent">Live IPOs on NSE <ExternalLink size={13} /></a>
          </div>
        </motion.section>

        <motion.section variants={rise} className="space-y-4">
          <div className="card p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted">Estimated listing gain</p>
              <span className={`rounded px-2 py-0.5 text-xs font-bold ${SIGNAL[est.signal]}`}>{est.signal}</span>
            </div>
            <motion.p key={Math.round(est.gainPct * 10)} initial={{ opacity: 0.4, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE }}
              className={`num mt-1 text-4xl font-bold tracking-tight ${tone(est.gainPct)}`}>{pct(est.gainPct, 1)}</motion.p>
            <p className="num text-xs text-muted">Likely range {pct(est.low, 0)} to {pct(est.high, 0)}</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-sm">
              <div><dt className="text-xs text-muted">Est. GMP</dt><dd className={`num font-bold ${tone(est.gmp)}`}>{fmtSigned(est.gmp, 'INR', 0)}</dd></div>
              <div><dt className="text-xs text-muted">Est. listing</dt><dd className="num font-bold">{fmt(est.listPrice, 'INR', 0)}</dd></div>
              <div><dt className="text-xs text-muted">Per lot</dt><dd className={`num font-bold ${tone(est.perLot)}`}>{fmtSigned(est.perLot, 'INR', 0)}</dd></div>
            </dl>
            {heard !== '' && Number.isFinite(heardN) && (
              <p className="mt-3 rounded-md bg-sunk px-3 py-2 text-xs">
                The GMP you heard (₹{heardN}) implies <b className={tone(heardN)}>{pct((heardN / inp.price) * 100, 1)}</b>.
                {Math.abs(heardN - est.gmp) > inp.price * 0.1 ? ' That is far from what demand suggests. Grey-market quotes are unregulated and often inflated.' : ' That is in line with what subscription demand suggests.'}
              </p>
            )}
          </div>

          <div className="card p-4">
            <h2 className="text-sm font-semibold">What drives this estimate</h2>
            <ul className="mt-3 space-y-2.5">
              {est.factors.map((f) => (
                <li key={f.label} className="text-xs">
                  <div className="flex justify-between gap-2"><span className="text-muted">{f.label}</span><span className={`num font-semibold ${tone(f.value)}`}>{pct(f.value, 1)}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-sunk">
                    <motion.div className={`h-full rounded-full ${f.value >= 0 ? 'bg-up' : 'bg-down'}`} initial={{ width: 0 }}
                      animate={{ width: `${(Math.abs(f.value) / maxAbs) * 100}%` }} transition={{ duration: 0.4, ease: EASE }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <p className="flex gap-2 card p-3 text-[11px] text-muted">
            <Info size={14} className="shrink-0" />
            This is a rough estimate from a simple rule (subscription demand, market mood, issue size), not a grey-market quote or advice.
            Studies find QIB and NII demand predict listing gains better than retail demand, but any single IPO can list far outside this range.
          </p>
        </motion.section>
      </div>

      {saved.length > 0 && (
        <motion.section variants={rise} className="overflow-x-auto card">
          <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Saved estimates</h2>
          <table className="w-full min-w-[560px] text-sm">
            <tbody>
              {saved.map((s, i) => (
                <tr key={s.at} className="border-b border-line last:border-b-0">
                  <td className="px-4 py-2.5 font-semibold">{s.name}</td>
                  <td className="num px-2 py-2.5 text-xs text-muted">₹{s.input.price} · QIB {s.input.qib}x · NII {s.input.nii}x · Retail {s.input.retail}x</td>
                  <td className={`num px-2 py-2.5 text-right font-semibold ${tone(s.gainPct)}`}>{pct(s.gainPct, 1)}</td>
                  <td className={`num px-2 py-2.5 text-right ${tone(s.gmp)}`}>{fmtSigned(s.gmp, 'INR', 0)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button onClick={() => { setName(s.name); setInp(s.input) }} className="mr-3 text-xs font-semibold text-accent">Load</button>
                    <button onClick={() => drop(i)} aria-label={`Delete ${s.name}`} className="text-muted hover:text-down"><Trash2 size={13} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </motion.section>
      )}
    </motion.div>
  )
}

function Num({ label, v, on, step = 1 }: { label: string; v: number; on: (v: string) => void; step?: number }) {
  return (
    <label className="block">
      <span className="text-xs text-muted">{label}</span>
      <input type="number" min={label.includes('%') ? undefined : 0} step={step} value={v} onChange={(e) => on(e.target.value)}
        className="num mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent" />
    </label>
  )
}
