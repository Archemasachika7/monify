import { motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, type Quote } from '../../lib/api'
import { fmt, ticker } from '../../lib/money'
import { DUR, EASE } from '../../lib/motion'
import { toast } from './Toast'
import { SymbolAvatar } from './Spark'

// Mirrors server/trading.ts charges() so the estimate matches the fill.
function estCharges(cur: string, side: string, v: number) {
  if (cur === 'INR') {
    const exch = v * 0.0000297, sebi = v * 0.000001
    return v * 0.001 + exch + sebi + (exch + sebi) * 0.18 + (side === 'BUY' ? v * 0.00015 : 15.93)
  }
  return side === 'SELL' ? v * 0.0000278 : 0
}

export function OrderPad({ quote, side: initialSide, held, cash, onClose, onDone }: {
  quote: Quote; side: 'BUY' | 'SELL'; held: number; cash: number; onClose: () => void; onDone?: () => void
}) {
  const [side, setSide] = useState(initialSide)
  const [type, setType] = useState<'MARKET' | 'LIMIT'>('MARKET')
  const [qty, setQty] = useState('1')
  const [price, setPrice] = useState(quote.price.toFixed(2))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [retry, setRetry] = useState(false)
  const pending = useRef<Parameters<typeof api.place>[0] | null>(null)
  const sending = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const reduce = useReducedMotion()
  const buy = side === 'BUY'

  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement
    element?.showModal()
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }) }
  }, [])

  const n = Math.max(0, Math.floor(Number(qty) || 0))
  const px = type === 'LIMIT' ? Number(price) || 0 : quote.price
  const value = n * px
  const fee = useMemo(() => estCharges(quote.currency, side, value), [quote.currency, side, value])
  const maxBuy = px > 0 ? Math.max(0, Math.floor(cash / (px + estCharges(quote.currency, 'BUY', px)))) : 0

  const submit = async () => {
    setErr('')
    if (sending.current) return
    if (!Number.isSafeInteger(n) || n < 1 || n > 1_000_000) return setErr('Enter a whole-share quantity from 1 to 10,00,000.')
    if (type === 'LIMIT' && (!Number.isFinite(px) || px <= 0)) return setErr('Enter a valid limit price.')
    setBusy(true)
    sending.current = true
    try {
      if ((await api.health()).orderRequestIds !== true) {
        setErr('Update the KellyOS server before placing demo orders from this version.')
        return
      }
      pending.current ??= { symbol: quote.symbol, side, type, qty: n, limitPrice: type === 'LIMIT' ? px : null, clientId: crypto.randomUUID() }
      const { order } = await api.place(pending.current)
      if (!order) throw new Error('Missing order response')
      pending.current = null
      if (order.status === 'FILLED') toast.fill(`${order.side === 'BUY' ? 'Bought' : 'Sold'} ${order.qty} ${ticker(order.symbol)} at ${fmt(order.fill_price, order.currency)}`, order.side)
      else toast.info(order.note ?? `${order.type === 'LIMIT' ? 'Limit' : 'Market'} order placed. It fills when the price is right.`)
      onDone?.()
      onClose()
    } catch (e) {
      const uncertain = pending.current !== null && (!(e instanceof ApiError) || e.status >= 500 || e.status === 408)
      if (!uncertain) pending.current = null
      setRetry(uncertain)
      setErr(uncertain ? 'We could not confirm the result. Retry this same order or check Orders before placing another.'
        : e instanceof ApiError ? e.message : 'Could not place the order. Try again.')
    } finally { sending.current = false; setBusy(false) }
  }

  return (
    <motion.dialog ref={dialog} aria-labelledby="paper-ticket-title"
        onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}
        onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); if (!busy) onClose() } }}
        onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}
        initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0, transition: { duration: DUR.standard, ease: EASE } }}
        className="fixed inset-x-0 top-auto bottom-0 mx-auto max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-panel pb-[env(safe-area-inset-bottom)] text-ink backdrop:bg-black/50 sm:top-20 sm:bottom-auto sm:rounded-xl">
        <header className="flex items-start gap-2 border-b border-line bg-accent-soft px-5 py-4">
          <span className="hidden sm:block"><SymbolAvatar symbol={quote.symbol} size={44} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-accent">Practice order · {quote.exchange}</p>
            <h2 id="paper-ticket-title" className="mt-1 text-lg font-bold">Paper {buy ? 'buy' : 'sell'} · {ticker(quote.symbol)}</h2>
          </div>
          <button onClick={() => { setSide(buy ? 'SELL' : 'BUY'); setErr('') }} disabled={busy || retry} className="min-h-11 rounded-md border border-line bg-panel px-2.5 text-xs font-semibold hover:bg-sunk">
            Switch to {buy ? 'Sell' : 'Buy'}
          </button>
          <button onClick={onClose} disabled={busy} aria-label="Close order ticket" className="grid size-11 place-items-center rounded-md hover:bg-panel"><X size={18} /></button>
        </header>

        <form className="space-y-4 p-5" onSubmit={(event) => { event.preventDefault(); void submit() }}>
          <div className="flex gap-1 rounded-md bg-sunk p-1 text-sm font-semibold">
            {(['MARKET', 'LIMIT'] as const).map((t) => (
              <button key={t} type="button" disabled={busy || retry} aria-pressed={type === t} onClick={() => setType(t)} className={`relative min-h-11 flex-1 rounded ${type === t ? 'text-ink' : 'text-muted'}`}>
                {type === t && <motion.span layoutId="otype" className="absolute inset-0 rounded bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.08)]" transition={{ duration: DUR.standard, ease: EASE }} />}
                <span className="relative">{t === 'MARKET' ? 'Market' : 'Limit'}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-muted">Quantity</span>
              <input inputMode="numeric" name="quantity" value={qty} disabled={busy || retry} onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, ''))}
                className="num mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-base font-semibold outline-none focus:border-accent" />
            </label>
            <label className="block">
              <span className="text-xs text-muted">Price</span>
              <input inputMode="decimal" name="limit-price" value={type === 'MARKET' ? 'At market' : price} disabled={type === 'MARKET' || busy || retry}
                onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                className="num mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-base font-semibold outline-none focus:border-accent disabled:bg-sunk disabled:text-muted" />
            </label>
          </div>
          <p className="text-xs text-muted">
            {buy ? <>You can buy up to <b className="num text-ink">{maxBuy.toLocaleString('en-IN')}</b> at this price.</> : <>You hold <b className="num text-ink">{held}</b> shares.</>}
          </p>

          {!quote.marketOpen && (
            <p className="rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">Queued for the next open session.{type === 'LIMIT' ? ' The price must also reach your limit.' : ''}</p>
          )}

          <dl className="space-y-1.5 border-t border-line pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Order value</dt><dd className="num font-medium">{fmt(value, quote.currency)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Est. charges</dt><dd className="num font-medium">{fmt(fee, quote.currency)}</dd></div>
            <div className="flex justify-between border-t border-line pt-1.5"><dt className="font-semibold">{buy ? 'Estimated total' : 'Estimated proceeds'}</dt><dd className="num font-bold">{fmt(buy ? value + fee : value - fee, quote.currency)}</dd></div>
          </dl>

          {err && <p className="text-sm text-down" role="alert">{err}</p>}

          <motion.button type="submit" whileTap={{ scale: 0.98 }} disabled={busy}
            className="w-full rounded-md main-action py-3 text-sm font-bold disabled:opacity-60">
            {busy ? 'Placing paper order…' : retry ? 'Retry this order' : `Place paper ${buy ? 'buy' : 'sell'} order`}
          </motion.button>
        </form>
    </motion.dialog>
  )
}
