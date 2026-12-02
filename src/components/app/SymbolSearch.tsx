import { AnimatePresence, motion } from 'motion/react'
import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type SearchResult } from '../../lib/api'
import { ticker } from '../../lib/money'
import { DUR, EASE } from '../../lib/motion'
import { SymbolAvatar } from './Spark'

// Broker-style search: type a name or ticker, Enter opens the first match. Press "/" to focus.
export function SymbolSearch({ onPick, autoFocus = false, placeholder = 'Search stocks', inputId }: {
  onPick?: (r: SearchResult) => void; autoFocus?: boolean; placeholder?: string; inputId?: string
}) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<SearchResult[]>([])
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const [settled, setSettled] = useState('')
  const resultId = useId()
  const input = useRef<HTMLInputElement>(null)
  const nav = useNavigate()

  useEffect(() => {
    if (!inputId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target as Element | null)?.closest('input, textarea, select, [contenteditable]')) {
        e.preventDefault(); input.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inputId])

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return
    let current = true
    const t = setTimeout(async () => {
      const results = await api.search(term).then((r) => r.results).catch(() => [])
      if (current) { setRes(results); setHi(0); setSettled(term) }
    }, 220)
    return () => { current = false; clearTimeout(t) }
  }, [q])

  const showResults = open && q.trim().length >= 2
  const pick = (r: SearchResult) => {
    setQ(''); setRes([]); setOpen(false); input.current?.blur()
    if (onPick) onPick(r)
    else nav(`/app/stock/${encodeURIComponent(r.symbol)}`)
  }

  return (
    <div className="relative w-full">
      <label className="flex min-h-11 items-center gap-2 rounded-md border border-line bg-sunk px-3 py-2 focus-within:border-accent focus-within:bg-panel">
        <Search size={15} className="shrink-0 text-muted" aria-hidden />
        <input ref={input} id={inputId} value={q} autoFocus={autoFocus} placeholder={placeholder} aria-label="Search stocks"
          role="combobox" aria-autocomplete="list" aria-controls={showResults ? resultId : undefined} aria-expanded={showResults}
          aria-activedescendant={showResults && res[hi] ? `${resultId}-${hi}` : undefined}
          onChange={(e) => { setQ(e.target.value); setRes([]); setSettled(''); setOpen(true) }}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && res.length) { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, res.length - 1)) }
            if (e.key === 'ArrowUp' && res.length) { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
            if (e.key === 'Enter' && showResults && res[hi]) { e.preventDefault(); pick(res[hi]) }
            if (e.key === 'Escape') setOpen(false)
          }}
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted" />
        {inputId && <kbd className="hidden rounded border border-line px-1.5 text-[10px] text-muted sm:block">/</kbd>}
      </label>
      <AnimatePresence>
        {showResults && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: DUR.quick, ease: EASE }}
            className="absolute inset-x-0 top-full z-40 mt-1 max-h-80 overflow-auto rounded-lg border border-line bg-panel py-1 shadow-[0_10px_30px_rgba(0,0,0,0.10)]">
            {!res.length && <p className="px-3 py-2 text-sm text-muted" role="status">{settled === q.trim() ? 'No matches. Try another name or ticker.' : 'Searching…'}</p>}
            <ul id={resultId} role="listbox" aria-label="Matching stocks">
            {res.map((r, i) => (
              <li key={r.symbol} id={`${resultId}-${i}`} role="option" aria-selected={i === hi}
                onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)} onMouseEnter={() => setHi(i)}
                className={`flex min-h-11 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-sm ${i === hi ? 'bg-sunk' : ''}`}>
                  <SymbolAvatar symbol={r.symbol} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{ticker(r.symbol)}</span>
                    <span className="block truncate text-xs text-muted">{r.name}</span>
                  </span>
                  <span className="rounded border border-line px-1.5 py-px text-[10px] font-semibold text-muted">{r.exchange}</span>
              </li>
            ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
