export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <img src="/favicon.svg?v=2" width="32" height="32" alt="" className="brand-mark size-8 shrink-0" />
      <span className={`${compact ? 'sr-only sm:not-sr-only ' : ''}text-lg font-bold tracking-[-0.025em]`}>Monify</span>
    </>
  )
}
