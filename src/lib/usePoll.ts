import { useCallback, useEffect, useRef, useState } from 'react'

// Fetch now, then every `ms` while the tab is visible. Returns data, error and a manual reload.
export function usePoll<T>(load: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const loadRef = useRef(load)
  loadRef.current = load

  const reload = useCallback(async () => {
    try { setData(await loadRef.current()); setError(null) } catch (e) { setError((e as Error).message) }
  }, [])

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (document.visibilityState === 'visible') {
        try { const d = await loadRef.current(); if (alive) { setData(d); setError(null) } } catch (e) { if (alive) setError((e as Error).message) }
      }
      if (alive) timer = setTimeout(tick, ms)
    }
    setData(null)
    tick()
    return () => { alive = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, ...deps])

  return { data, error, reload }
}
