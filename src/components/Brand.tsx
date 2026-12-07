/** compact hides the name on phones. "always" hides it until the side menu is wide enough. */
export function Brand({ compact = false }: { compact?: boolean | 'always' }) {
  return (
    <>
      <img src="/favicon.svg?v=5" width="32" height="32" alt="" className="brand-mark size-8 shrink-0" />
      <span className={`${compact === 'always' ? 'sr-only ' : compact ? 'sr-only sm:not-sr-only ' : ''}text-lg font-bold tracking-[-0.025em]`}>KellyOS</span>
    </>
  )
}
