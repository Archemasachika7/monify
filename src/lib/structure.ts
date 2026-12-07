// Price structure on daily bars: swing highs and lows, breaks of structure, and fair-value gaps.
// Methods follow the open-source Market Lab project's descriptions, rebuilt here from the method only.
// These describe what the chart already did. They are not signals or advice.
// The same rules are in native/engine/src/structure.rs; both have tests with the same small chart.

export type Bar = { high: number; low: number; close: number }

export type Swing = {
  index: number
  price: number
  high: boolean
  /** HH, LH (highs) or HL, LL (lows), against the previous swing of the same kind. Empty for the first. */
  label: '' | 'HH' | 'LH' | 'HL' | 'LL'
}

/** A close beyond the last confirmed swing. With the trend it is a break of structure (BOS); against it, a change of character (CHoCH). */
export type Break = { index: number; level: number; from: number; up: boolean; choch: boolean }

export type GapState = 'open' | 'touched' | 'filled'
/** Three bars where the first and third do not overlap. Upward when the third bar's low is above the first bar's high. */
export type Gap = { index: number; top: number; bottom: number; up: boolean; state: GapState; filledAt: number | null }

export type Structure = { swings: Swing[]; breaks: Break[]; gaps: Gap[] }

/** A swing beats `n` bars on each side, so it is only known `n` bars later. */
export function swings(bars: Bar[], n: number): Swing[] {
  const out: Swing[] = []
  for (let i = n; i < bars.length - n; i++) {
    const left = bars.slice(i - n, i)
    const right = bars.slice(i + 1, i + n + 1)
    const { high, low } = bars[i]
    if (left.every((b) => high > b.high) && right.every((b) => high >= b.high)) out.push({ index: i, price: high, high: true, label: '' })
    if (left.every((b) => low < b.low) && right.every((b) => low <= b.low)) out.push({ index: i, price: low, high: false, label: '' })
  }
  let lastHigh: number | null = null
  let lastLow: number | null = null
  for (const swing of out) {
    if (swing.high) {
      swing.label = lastHigh === null ? '' : swing.price > lastHigh ? 'HH' : 'LH'
      lastHigh = swing.price
    } else {
      swing.label = lastLow === null ? '' : swing.price < lastLow ? 'LL' : 'HL'
      lastLow = swing.price
    }
  }
  return out
}

/** Breaks of the last confirmed swing high or low by a close. A swing counts only once it is confirmed. */
export function breaks(bars: Bar[], found: Swing[], n: number): Break[] {
  const out: Break[] = []
  let trend = 0
  let high: Swing | null = null
  let low: Swing | null = null
  let next = 0
  bars.forEach((bar, i) => {
    while (next < found.length && found[next].index + n <= i) {
      if (found[next].high) high = found[next]
      else low = found[next]
      next++
    }
    if (high && bar.close > high.price) {
      out.push({ index: i, level: high.price, from: high.index, up: true, choch: trend === -1 })
      trend = 1
      high = null
    }
    if (low && bar.close < low.price) {
      out.push({ index: i, level: low.price, from: low.index, up: false, choch: trend === 1 })
      trend = -1
      low = null
    }
  })
  return out
}

/** Fair-value gaps and whether later bars reached into them (touched) or through them (filled). */
export function gaps(bars: Bar[]): Gap[] {
  const out: Gap[] = []
  for (let i = 2; i < bars.length; i++) {
    const first = bars[i - 2]
    const third = bars[i]
    let gap: Gap
    if (third.low > first.high) gap = { index: i, top: third.low, bottom: first.high, up: true, state: 'open', filledAt: null }
    else if (third.high < first.low) gap = { index: i, top: first.low, bottom: third.high, up: false, state: 'open', filledAt: null }
    else continue
    for (let j = i + 1; j < bars.length; j++) {
      const later = bars[j]
      const through = gap.up ? later.low <= gap.bottom : later.high >= gap.top
      const into = gap.up ? later.low < gap.top : later.high > gap.bottom
      if (through) {
        gap.state = 'filled'
        gap.filledAt = j
        break
      }
      if (into) gap.state = 'touched'
    }
    out.push(gap)
  }
  return out
}

/** Everything at once, with 2 bars on each side for swings. */
export function structure(bars: Bar[]): Structure {
  const found = swings(bars, 2)
  return { swings: found, breaks: breaks(bars, found, 2), gaps: gaps(bars) }
}
