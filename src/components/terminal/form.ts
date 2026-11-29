import { useState } from 'react'

export const input = 'min-h-10 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink'
export const button = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-line px-3 text-sm font-semibold hover:bg-sunk disabled:opacity-50'
export const primary = button + ' border-transparent bg-accent text-on-accent hover:bg-accent/90'

export const percent = (value: number | null, digits = 1) => value == null ? '—' : `${(value * 100).toFixed(digits)}%`
export const decimal = (value: number | null) => value == null ? '—' : value.toFixed(2)

export function useRun<T>() {
  const [result, setResult] = useState<T>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(task: () => Promise<T | undefined>) {
    setResult(undefined)
    setError('')
    setBusy(true)
    try { setResult(await task()) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Request failed.') }
    finally { setBusy(false) }
  }
  return { result, error, busy, run }
}
