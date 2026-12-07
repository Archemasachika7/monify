// Approximate delivery-trade charges, shared by the server's demo orders and script backtests, so both
// cost the same. India: STT 0.1% both sides, exchange 0.00297%, SEBI, GST on fees, stamp duty 0.015% on
// buys, DP charge on sells; zero brokerage. US: zero commission, tiny SEC fee on sells.
export function charges(currency: string, side: string, value: number) {
  if (currency === 'INR') {
    const stt = value * 0.001
    const exch = value * 0.0000297
    const sebi = value * 0.000001
    const gst = (exch + sebi) * 0.18
    const stamp = side === 'BUY' ? value * 0.00015 : 0
    const dp = side === 'SELL' ? 15.93 : 0
    return round(stt + exch + sebi + gst + stamp + dp)
  }
  return side === 'SELL' ? round(value * 0.0000278) : 0
}
const round = (v: number) => Math.round(v * 100) / 100
