#!/usr/bin/env node
// KellyOS in the terminal. Needs Node.js 20 or newer and nothing else. It also works over SSH.
// Reads MONIFY_URL and MONIFY_TOKEN from the environment, and saves nothing to disk.
import { randomUUID } from 'node:crypto'

const HELP = `KellyOS in the terminal

  node monify.mjs search <name>                    Find a stock's full symbol
  node monify.mjs quote <symbol> [symbol...]       Get recent quotes
  node monify.mjs analyze <symbol>                 Returns, volatility and tail risk
  node monify.mjs pair <symbol> <symbol>           Cointegration test
  node monify.mjs backtest <symbol> <rule> [bps]   Rule: trend, momentum or breakout
  node monify.mjs portfolio                        Demo cash and holdings
  node monify.mjs orders                           Recent demo orders
  node monify.mjs buy <symbol> <shares> [limit]    Place a demo order (virtual money)
  node monify.mjs sell <symbol> <shares> [limit]   Place a demo order (virtual money)
  node monify.mjs cancel <order id>                Cancel an open demo order
  node monify.mjs tools                            List what your token can do

Add --json for JSON output.
To safely retry a buy or sell, add --request-id and the ID shown with the error.

Set MONIFY_URL to your KellyOS address and MONIFY_TOKEN to a token from Account menu > Connect AI.
Use full symbols, such as RELIANCE.NS or AAPL. KellyOS cannot place real trades.`

class UsageError extends Error {}

// Motion: the rosette on help, and a candle strip while waiting. Only on an interactive terminal, never with
// --json, in CI, with TERM=dumb or with MONIFY_MOTION=off. MONIFY_MOTION=on forces it, for recordings.
// NO_COLOR turns off colour. The cursor is always given back, even after Ctrl+C.
const ESC = '\x1b['
let quiet = false
const forced = process.env.MONIFY_MOTION === 'on'
const moving = (stream) => !quiet && (forced || (stream.isTTY && !process.env.CI && process.env.TERM !== 'dumb' && process.env.MONIFY_MOTION !== 'off'))
const colour = (stream) => (forced || stream.isTTY) && !('NO_COLOR' in process.env) && process.env.TERM !== 'dumb'
const tint = (stream, rgb, text) => (colour(stream) ? `${ESC}38;2;${rgb}m${text}${ESC}0m` : text)
const strong = (stream, text) => (colour(stream) ? `${ESC}1m${text}${ESC}0m` : text)
const LIME = '223;230;80'
const OLIVE = '150;150;60'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let hidden = false
const showCursor = () => {
  if (hidden) process.stdout.write(`${ESC}?25h`)
  hidden = false
}
process.on('SIGINT', () => {
  showCursor()
  process.stderr.write('\n')
  process.exit(130)
})

/**
 * The banknote rosette from the opening trip, drawn in braille dots (2 by 4 per character, so the dots are
 * square). `drawn` from 0 to 1 sweeps each ring around, as the paper shader does.
 */
function rosette(drawn, cols = 34, rows = 15) {
  const grid = new Uint8Array(cols * rows)
  const bits = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]]
  const width = cols * 2
  const height = rows * 4
  const scale = (height / 2 - 1) / 0.46
  const plot = (x, y) => {
    const px = Math.round(width / 2 + x * scale)
    const py = Math.round(height / 2 - y * scale)
    if (px >= 0 && px < width && py >= 0 && py < height) grid[(py >> 2) * cols + (px >> 1)] |= bits[py & 3][px & 1]
  }
  // Four rings (two inner) stay readable at terminal size; the paper shader uses twelve.
  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2
    for (let step = 0; step <= 900; step++) {
      const reach = step / 900
      if (reach > drawn * 1.08) break
      const a = reach * Math.PI * 2 - Math.PI
      const ring = 0.36 + 0.058 * Math.sin(a * 12 + turn) + 0.034 * Math.sin(a * 5 - turn * 2)
      const inner = 0.185 + 0.036 * Math.sin(a * 8 - turn) + 0.02 * Math.sin(a * 16 + turn)
      plot(Math.cos(a) * ring, Math.sin(a) * ring)
      if (i < 2) plot(Math.cos(a) * inner, Math.sin(a) * inner)
    }
  }
  const lines = []
  for (let row = 0; row < rows; row++) {
    let line = ''
    for (let col = 0; col < cols; col++) {
      const cell = grid[row * cols + col]
      line += cell ? String.fromCharCode(0x2800 + cell) : ' '
    }
    lines.push(line)
  }
  return lines
}

/** About 1.6 seconds: the rosette draws itself while the question types in beside it. */
async function intro() {
  const out = process.stdout
  const rows = 15
  const title = 'What is money?'
  const frames = 34
  out.write(`${ESC}?25l`)
  hidden = true
  try {
    for (let frame = 0; frame <= frames; frame++) {
      const t = frame / frames
      const drawn = 1 - (1 - Math.min(1, t / 0.75)) ** 3
      const typed = Math.round(title.length * Math.min(1, Math.max(0, (t - 0.35) / 0.45)))
      const caret = typed < title.length && frame % 4 < 2 ? tint(out, LIME, '▌') : ''
      const beside = Array(rows).fill('')
      beside[6] = strong(out, title.slice(0, typed)) + caret
      if (t > 0.8) beside[8] = 'Paper, ink and a promise.'
      if (t > 0.9) beside[9] = tint(out, OLIVE, 'Practise here, with virtual money.')
      const art = rosette(drawn)
      if (frame) out.write(`${ESC}${rows}A`)
      out.write(art.map((line, i) => `${ESC}2K  ${tint(out, OLIVE, line)}   ${beside[i]}`).join('\n') + '\n')
      await sleep(46)
    }
  } finally {
    showCursor()
  }
  out.write('\n')
}

/** While a reply is on its way: a strip of candles that ticks along, then disappears. */
async function waiting(promise, label = 'Asking KellyOS') {
  const err = process.stderr
  if (!moving(err)) return promise
  const candles = '▁▂▄▃▅▆▄▇▅▆▃▅▂▄▆▇'
  let frame = 0
  let drew = false
  const timer = setInterval(() => {
    drew = true
    const strip = Array.from({ length: 8 }, (_, i) => candles[(frame + i * 3) % candles.length]).join('')
    err.write(`\r${ESC}2K${tint(err, LIME, strip)} ${label}${'.'.repeat(1 + ((frame >> 2) % 3))}`)
    frame++
  }, 90)
  try {
    return await promise
  } finally {
    clearInterval(timer)
    if (drew) err.write(`\r${ESC}2K`)
  }
}

function settings() {
  const token = process.env.MONIFY_TOKEN?.trim()
  if (!token) throw new UsageError('Set MONIFY_TOKEN first. Create a token from Account menu > Connect AI.')
  if (!/^mfy_[A-Za-z0-9_-]{43}$/.test(token)) throw new UsageError('MONIFY_TOKEN is not a KellyOS token. Tokens start with mfy_.')
  let url
  try { url = new URL(process.env.MONIFY_URL ?? '') } catch { throw new UsageError('Set MONIFY_URL to your KellyOS address, such as https://example.com.') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new UsageError('MONIFY_URL must start with https:// so your token stays private. Only localhost can use http://.')
  }
  return { token, endpoint: new URL('/mcp', url) }
}

async function rpc(method, params) {
  const { token, endpoint } = settings()
  const response = await waiting(fetch(endpoint, {
    method: 'POST',
    redirect: 'error', // never send the token to another address
    signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }))
  const reply = await response.json().catch(() => null)
  if (!response.ok || reply?.error) throw new Error(reply?.error?.message ?? `KellyOS returned an error (${response.status}).`)
  if (!reply?.result) throw new Error('This address did not return a KellyOS reply. Check MONIFY_URL.')
  return reply.result
}

async function call(name, args = {}) {
  const result = await rpc('tools/call', { name, arguments: args })
  const text = result.content?.[0]?.text ?? ''
  if (result.isError) throw new Error(text || 'KellyOS could not complete this request.')
  return JSON.parse(text)
}

/** Remove control characters, so text from the server cannot change the terminal. */
// eslint-disable-next-line no-control-regex
const clean = (value) => String(value).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')

function show(value, indent = '') {
  if (Array.isArray(value)) {
    if (!value.length) return console.log(`${indent}(none)`)
    value.forEach((item, i) => {
      if (item && typeof item === 'object') {
        if (i) console.log('')
        show(item, indent)
      } else console.log(`${indent}- ${clean(item)}`)
    })
    return
  }
  for (const [key, item] of Object.entries(value)) {
    if (item && typeof item === 'object') {
      console.log(`${indent}${clean(key)}:`)
      show(item, `${indent}  `)
    } else console.log(`${indent}${clean(key)}: ${item === null ? 'not available' : clean(item)}`)
  }
}

function positive(value, label, whole = false) {
  const number = Number(value)
  if (!value || !Number.isFinite(number) || number <= 0 || (whole && !Number.isInteger(number))) {
    throw new UsageError(`${label} must be a ${whole ? 'whole ' : ''}number above 0.`)
  }
  return number
}

function expect(args, min, max = min) {
  if (args.length < min || args.length > max) throw new UsageError('Check the command. Run "node monify.mjs help" for examples.')
}

async function order(side, args, givenId) {
  expect(args, 2, 3)
  const [symbol, shares, limit] = args
  const quantity = positive(shares, 'Shares', true)
  const limitPrice = limit === undefined ? undefined : positive(limit, 'Limit price')
  const requestId = givenId ?? randomUUID()
  settings() // check the settings before showing a retry ID
  try {
    return await call('place_demo_order', {
      requestId, symbol, side, quantity, type: limitPrice === undefined ? 'MARKET' : 'LIMIT', ...(limitPrice !== undefined && { limitPrice }),
    })
  } catch (error) {
    const offline = error instanceof TypeError || error?.name === 'TimeoutError'
    const reason = offline ? 'KellyOS did not reply. Check MONIFY_URL and your connection.' : error.message
    throw new Error(`${reason}\nIf you are not sure the order was placed, check your orders. To retry it safely, run the same command with: --request-id ${requestId}`)
  }
}

async function run(argv) {
  const args = [...argv]
  const json = args.includes('--json')
  if (json) args.splice(args.indexOf('--json'), 1)
  quiet = json
  const at = args.indexOf('--request-id')
  let requestId
  if (at >= 0) {
    requestId = args[at + 1]
    if (!requestId) throw new UsageError('Add the ID after --request-id.')
    args.splice(at, 2)
  }
  const [command = 'help', ...rest] = args
  if (requestId && command !== 'buy' && command !== 'sell') throw new UsageError('Use --request-id only with buy or sell.')
  const commands = {
    search: () => { expect(rest, 1, 10); return call('search_stocks', { query: rest.join(' ') }) },
    quote: () => { expect(rest, 1, 10); return call('get_quotes', { symbols: rest }) },
    analyze: () => { expect(rest, 1); return call('analyze_stock', { symbol: rest[0] }) },
    pair: () => { expect(rest, 2); return call('compare_pair', { first: rest[0], second: rest[1] }) },
    backtest: () => {
      expect(rest, 2, 3)
      const cost = rest[2] === undefined ? {} : { costBps: rest[2] === '0' ? 0 : positive(rest[2], 'Cost') }
      return call('backtest_rule', { symbol: rest[0], family: rest[1], ...cost })
    },
    portfolio: () => { expect(rest, 0); return call('get_demo_portfolio') },
    orders: () => { expect(rest, 0); return call('list_demo_orders') },
    buy: () => order('BUY', rest, requestId),
    sell: () => order('SELL', rest, requestId),
    cancel: () => { expect(rest, 1); return call('cancel_demo_order', { orderId: positive(rest[0], 'Order ID', true) }) },
    tools: async () => { expect(rest, 0); return (await rpc('tools/list', {})).tools.map(({ name, description }) => ({ name, description })) },
  }
  if (['help', '--help', '-h'].includes(command)) {
    if (moving(process.stdout)) await intro()
    return console.log(HELP)
  }
  if (!Object.hasOwn(commands, command)) throw new UsageError(`"${clean(command)}" is not a command. Run "node monify.mjs help" to see them all.`)
  const result = await commands[command]()
  if (json) console.log(JSON.stringify(result, null, 2))
  else show(result)
}

run(process.argv.slice(2)).catch((error) => {
  const offline = error instanceof TypeError || error?.name === 'TimeoutError'
  const message = offline ? 'KellyOS did not reply. Check MONIFY_URL and your connection.' : error?.message ?? 'Something went wrong.'
  console.error(message.split('\n').map(clean).join('\n'))
  process.exitCode = error instanceof UsageError ? 2 : 1
})
