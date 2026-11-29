import { useEffect, useState } from 'react'
import { loadHistories } from './terminalData'
import type { History } from './terminalMath'

const TTL = 10 * 60_000
const cache = new Map<string, { at: number; value: Promise<History> }>()

/** Panes showing the same stock share one request. Failures are not cached. */
function load(symbol: string) {
  const hit = cache.get(symbol)
  if (hit && Date.now() - hit.at < TTL) return hit.value
  const value = loadHistories([symbol], '2Y').then(({ histories }) => {
    if (!histories.length) throw new Error(`No daily history for ${symbol}. Check the ticker, or add US or IN after it.`)
    return histories[0]
  })
  cache.set(symbol, { at: Date.now(), value })
  value.catch(() => { if (cache.get(symbol)?.value === value) cache.delete(symbol) })
  return value
}

interface State { key: string; histories: History[]; missing: string[]; error: string }

/** Daily history for a comma-separated symbol list. With `partial`, missing symbols do not fail the rest. */
export function useHistories(key: string, partial = false) {
  const [state, setState] = useState<State | null>(null)
  useEffect(() => {
    let alive = true
    const symbols = key.split(',')
    void Promise.allSettled(symbols.map(load)).then((results) => {
      if (!alive) return
      const histories = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
      const failure = results.find((result) => result.status === 'rejected')
      const failed = failure && (!partial || !histories.length)
      setState({
        key, histories: failed ? [] : histories,
        missing: symbols.filter((_, i) => results[i].status === 'rejected'),
        error: failed ? (failure.reason instanceof Error ? failure.reason.message : 'Price history could not be loaded.') : '',
      })
    })
    return () => { alive = false }
  }, [key, partial])
  // Never show one stock's numbers under another stock's name while the next one loads.
  return state?.key === key ? state : null
}
