/** Shown while a screen's code loads. index.html has the same drawing for the first load, so keep them matching. */
export function Loading() {
  return (
    <div className="boot boot-page" role="status">
      <svg viewBox="0 0 64 64" aria-hidden>
        <rect width="64" height="64" rx="14" fill="#2d322c" />
        <g className="boot-candle"><path d="M18 17v33" stroke="#fdfdf6" strokeWidth="2.5" strokeLinecap="round" /><rect x="14" y="23" width="8" height="21" rx="1.5" fill="#dfe650" /></g>
        <g className="boot-candle"><path d="M46 13v34" stroke="#fdfdf6" strokeWidth="2.5" strokeLinecap="round" /><rect x="42" y="18" width="8" height="23" rx="1.5" fill="#fdfdf6" /></g>
        <path className="boot-line" pathLength="1" d="M18 24 31 37 46 21" fill="none" stroke="#fdfdf6" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <circle className="boot-dot" r="3.5" />
      </svg>
      <span>Loading</span>
    </div>
  )
}
