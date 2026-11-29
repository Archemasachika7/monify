import { Check, Copy } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { guides } from '../../lib/connect'

function Code({ code, label }: { code: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setState('copied')
    } catch { setState('failed') }
    setTimeout(() => setState('idle'), 2000)
  }
  return (
    <div className="mt-2 overflow-hidden rounded-lg bg-market-night text-white">
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-white/15 pl-4">
        <span className="truncate text-xs text-market-mist">{label}</span>
        <button type="button" onClick={copy} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-4 text-xs font-semibold hover:bg-white/10">
          {state === 'copied' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Select the text to copy it' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed" tabIndex={0} aria-label={label}><code>{code}</code></pre>
    </div>
  )
}

/** Setup steps for each AI app and the terminal. None of them contains a real token. */
export function SetupGuide({ origin, initial = 'claude' }: { origin: string; initial?: string }) {
  const id = useId()
  const list = guides(origin)
  const [active, setActive] = useState(() => Math.max(0, list.findIndex((item) => item.id === initial)))
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const guide = list[active]

  const onKey = (event: KeyboardEvent) => {
    const next = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: list.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const index = (next + list.length) % list.length
    setActive(index)
    tabs.current[index]?.focus()
  }

  return (
    <div className="min-w-0">
      <div role="tablist" aria-label="Choose an app" onKeyDown={onKey} className="scroll-thin flex overflow-x-auto border-b border-line">
        {list.map((item, i) => (
          <button key={item.id} ref={(element) => { tabs.current[i] = element }} type="button" role="tab" id={`${id}-tab-${item.id}`}
            aria-selected={i === active} aria-controls={`${id}-panel`} tabIndex={i === active ? 0 : -1} onClick={() => setActive(i)}
            className={`min-h-11 shrink-0 border-b-2 px-3 text-sm font-semibold sm:px-4 ${i === active ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink'}`}>
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${guide.id}`} className="pt-5">
        <ol className="space-y-5">
          {guide.steps.map((step, i) => (
            <li key={`${guide.id}-${i}`} className="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-2">
              <span aria-hidden className="num text-sm text-muted">{i + 1}.</span>
              <div className="min-w-0">
                <p className="text-sm leading-relaxed">{step.text}</p>
                {step.code && <Code key={step.code} code={step.code} label={step.label ?? guide.label} />}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
