import { motion } from 'motion/react'
import { ArrowLeft, ArrowRight, ExternalLink, FileSearch, Info } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rise, stagger } from '../../lib/motion'

// Research reports on HFT / prop-firm activity, produced by the /hft-research command in Claude Code
// and served as static JSON from public/research/. Read-only here.
type Confidence = 'filed' | 'reported' | 'inferred'
interface Source { title: string; url: string; publisher?: string; date?: string }
interface Finding { firm: string; theme: string; date?: string; claim: string; confidence: Confidence; sources: Source[] }
interface Report {
  id: string; title: string; window: { from: string; to: string }; focus?: string; generatedAt: string
  summary: string[]; themes?: { name: string; takeaway: string }[]; findings: Finding[]
  lessons?: string[]; notFound?: string[]; caveats?: string[]
}
interface IndexEntry { id: string; title: string; window: { from: string; to: string }; focus?: string; generatedAt: string; findings: number }

const CONF: Record<Confidence, { label: string; cls: string; note: string }> = {
  filed: { label: 'Filed', cls: 'bg-accent-soft text-accent', note: 'From a filing, regulator or exchange document' },
  reported: { label: 'Reported', cls: 'bg-sunk text-ink', note: 'Reported by the press' },
  inferred: { label: 'Inferred', cls: 'bg-warn-soft text-warn', note: 'A pattern drawn from several sources' },
}
const day = (s: string) => new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : undefined)

export function Research() {
  const [index, setIndex] = useState<IndexEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [id, setId] = useState<string | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [firm, setFirm] = useState('All')
  const [evidence, setEvidence] = useState<Confidence | 'all'>('all')
  const [reportError, setReportError] = useState<string>()

  useEffect(() => {
    fetch('/research/index.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { reports?: IndexEntry[] }) => { const list = d.reports ?? []; setIndex(list); setId(list[0]?.id ?? null) })
      .catch(() => { setFailed(true); setIndex([]) })
  }, [])
  useEffect(() => {
    if (!id) return
    const request = new AbortController()
    fetch(`/research/${encodeURIComponent(id)}.json`, { cache: 'no-cache', signal: request.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: Report) => { if (!request.signal.aborted) setReport(data) })
      .catch(() => { if (!request.signal.aborted) setReportError(id) })
    return () => request.abort()
  }, [id])

  const firms = useMemo(() => ['All', ...new Set((report?.findings ?? []).map((f) => f.firm))], [report])
  const shown = (report?.findings ?? []).filter((f) => (firm === 'All' || f.firm === firm) && (evidence === 'all' || f.confidence === evidence))

  return (
    <motion.div variants={stagger(3, 0.06)} initial="hidden" animate="show" className="space-y-4">
      <motion.header variants={rise} className="rounded-xl border border-line bg-panel p-5 sm:p-7">
        <Link to="/app/gym" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent"><ArrowLeft size={16} /> Quant Gym</Link>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">HFT research</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">Read source-linked reports on high-frequency and proprietary trading firms. Filter findings by firm or type of evidence.</p>
      </motion.header>

      {index == null ? (
        <p className="py-10 text-center text-sm text-muted">Loading reports...</p>
      ) : index.length === 0 ? (
        <motion.section variants={rise} className="card p-6 text-center">
          <span className="mx-auto grid size-10 place-items-center rounded-md bg-accent-soft text-accent"><FileSearch size={20} /></span>
          <h2 className="mt-3 font-semibold">No research reports yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">{failed ? 'The report list could not be loaded. Refresh the page to try again.' : 'Research reports will appear here as they are published.'}</p>
        </motion.section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <motion.nav variants={rise} aria-label="Reports" className="h-fit card p-2">
            {index.map((r) => (
              <button key={r.id} onClick={() => { setId(r.id); setFirm('All'); setEvidence('all') }} aria-current={r.id === id}
                className={`block w-full rounded-md px-3 py-2 text-left text-sm ${r.id === id ? 'bg-accent-soft' : 'hover:bg-sunk'}`}>
                <span className={`block font-semibold ${r.id === id ? 'text-accent' : ''}`}>{r.title}</span>
                <span className="num block text-xs text-muted">{day(r.window.from)} – {day(r.window.to)} · {r.findings} findings</span>
              </button>
            ))}
          </motion.nav>

          {report && report.id === id ? (
            <motion.article key={report.id} variants={rise} initial="hidden" animate="show" className="space-y-4">
              <section className="card p-4">
                <p className="num text-xs text-muted">{day(report.window.from)} – {day(report.window.to)}{report.focus ? ` · ${report.focus}` : ''} · researched {day(report.generatedAt)}</p>
                <h2 className="mt-1 text-lg font-bold">{report.title}</h2>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">{report.summary.map((s) => <li key={s}>{s}</li>)}</ul>
              </section>

              {!!report.themes?.length && (
                <section className="grid gap-3 sm:grid-cols-2">
                  {report.themes.map((t) => (
                    <div key={t.name} className="card p-4">
                      <h3 className="text-sm font-semibold">{t.name}</h3>
                      <p className="mt-1 text-sm text-muted">{t.takeaway}</p>
                    </div>
                  ))}
                </section>
              )}

              <section className="card">
                <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                  <h3 className="mr-auto text-sm font-semibold">Findings <span role="status" className="num font-normal text-muted">({shown.length})</span></h3>
                  <label className="flex items-center gap-2 text-xs text-muted">Firm
                    <select value={firm} onChange={(e) => setFirm(e.target.value)} className="min-h-11 max-w-44 rounded-md border border-line bg-panel px-2 text-sm text-ink">
                      {firms.map((f) => <option key={f}>{f}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-muted">Evidence
                    <select value={evidence} onChange={(event) => setEvidence(event.target.value as typeof evidence)} className="min-h-11 rounded-md border border-line bg-panel px-2 text-sm text-ink">
                      <option value="all">All</option>
                      {Object.entries(CONF).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
                    </select>
                  </label>
                </div>
                {!shown.length && <p className="p-4 text-sm text-muted">No findings match these filters. Try a different firm or evidence type.</p>}
                <ul className="divide-y divide-line">
                  {shown.map((f, i) => (
                    <li key={`${f.firm}-${i}`} className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <b className="text-sm">{f.firm}</b>
                        <span className="text-muted">{f.theme}{f.date ? ` · ${day(f.date)}` : ''}</span>
                        <span title={CONF[f.confidence]?.note} className={`ml-auto rounded px-1.5 py-0.5 font-semibold ${CONF[f.confidence]?.cls ?? 'bg-sunk'}`}>{CONF[f.confidence]?.label ?? f.confidence}</span>
                      </div>
                      <p className="mt-1.5 text-sm">{f.claim}</p>
                      <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                        {f.sources.map((s) => {
                          const href = safeUrl(s.url)
                          return href
                            ? <a key={s.url} href={href} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 font-semibold text-accent">{s.publisher ?? s.title}{s.date ? `, ${day(s.date)}` : ''}<ExternalLink size={11} /></a>
                            : <span key={s.title} className="text-muted">{s.title}</span>
                        })}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              {(['lessons', 'notFound', 'caveats'] as const).map((k) => !!report[k]?.length && (
                <section key={k} className="card p-4">
                  <h3 className="text-sm font-semibold">{k === 'lessons' ? 'What this teaches' : k === 'notFound' ? 'Searched, no reliable answer' : 'Read with care'}</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">{report[k]!.map((s) => <li key={s}>{s}</li>)}</ul>
                  {k === 'lessons' && (
                    <Link to="/app/gym/order-book" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent hover:underline">
                      Practice spreads and fills in Order-book replay <ArrowRight size={15} className="shrink-0" aria-hidden />
                    </Link>
                  )}
                </section>
              ))}
            </motion.article>
          ) : (
            <p className="py-10 text-center text-sm text-muted" role="status">{reportError === id ? 'This report could not be loaded. Refresh the page to try again.' : 'Loading report…'}</p>
          )}
        </div>
      )}

      <motion.p variants={rise} className="flex gap-2 card p-3 text-[11px] text-muted">
        <Info size={14} className="shrink-0" />
        For learning how professional firms operate. Not investment advice. 13F filings arrive about 45 days after each quarter and show holdings, not strategies.
      </motion.p>
    </motion.div>
  )
}
