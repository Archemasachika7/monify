import type { ReactNode } from 'react'

export function Field({ title, children }: { title: string; children: ReactNode }) {
  return <label className="block min-w-0"><span className="mb-1 block text-sm font-medium">{title}</span>{children}</label>
}

export function Metrics({ data }: { data: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
      {data.map(([label, value]) => (
        <div key={label} className="min-w-0 bg-panel p-3">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="num mt-1 break-words font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ErrorLine({ error }: { error: string }) {
  return error ? <p className="text-sm text-warn" role="alert">{error}</p> : null
}
