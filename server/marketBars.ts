import type { Bar } from './market.js'

const indiaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
const usDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })

export function marketDay(time: number, market: 'IN' | 'US') {
  return (market === 'IN' ? indiaDay : usDay).format(time * 1000)
}

export function latestMarketDay(bars: Bar[], market: 'IN' | 'US') {
  if (!bars.length) return bars
  const day = marketDay(bars[bars.length - 1].time, market)
  return bars.filter((bar) => marketDay(bar.time, market) === day)
}

export function weeklyIndiaBars(bars: Bar[]) {
  const weeks = new Map<number, Bar>()
  for (const bar of bars) {
    const date = new Date(`${marketDay(bar.time, 'IN')}T00:00:00Z`)
    const monday = date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
    const previous = weeks.get(monday)
    if (!previous) weeks.set(monday, { ...bar })
    else {
      previous.high = Math.max(previous.high, bar.high)
      previous.low = Math.min(previous.low, bar.low)
      previous.close = bar.close
      previous.volume += bar.volume
    }
  }
  return [...weeks.values()]
}
