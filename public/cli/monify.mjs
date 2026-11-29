#!/usr/bin/env node
// Monify in the terminal. Needs Node.js 20 or newer and nothing else. It also works over SSH.
// Reads MONIFY_URL and MONIFY_TOKEN from the environment, and saves nothing to disk.
import { randomUUID } from 'node:crypto'

const HELP = `Monify in the terminal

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

Set MONIFY_URL to your Monify address and MONIFY_TOKEN to a token from Account menu > Connect AI.
Use full symbols, such as RELIANCE.NS or AAPL. Monify cannot place real trades.`

class UsageError extends Error {}

function settings() {
  const token = process.env.MONIFY_TOKEN?.trim()
  if (!token) throw new UsageError('Set MONIFY_TOKEN first. Create a token from Account menu > Connect AI.')
  if (!/^mfy_[A-Za-z0-9_-]{43}$/.test(token)) throw new UsageError('MONIFY_TOKEN is not a Monify token. Tokens start with mfy_.')
  let url
  try { url = new URL(process.env.MONIFY_URL ?? '') } catch { throw new UsageError('Set MONIFY_URL to your Monify address, such as https://example.com.') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new UsageError('MONIFY_URL must start with https:// so your token stays private. Only localhost can use http://.')
  }
  return { token, endpoint: new URL('/mcp', url) }
}

async function rpc(method, params) {
  const { token, endpoint } = settings()
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error', // never send the token to another address
    signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const reply = await response.json().catch(() => null)
  if (!response.ok || reply?.error) throw new Error(reply?.error?.message ?? `Monify returned an error (${response.status}).`)
  if (!reply?.result) throw new Error('This address did not return a Monify reply. Check MONIFY_URL.')
  return reply.result
}

async function call(name, args = {}) {
  const result = await rpc('tools/call', { name, arguments: args })
  const text = result.content?.[0]?.text ?? ''
  if (result.isError) throw new Error(text || 'Monify could not complete this request.')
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
    const reason = offline ? 'Monify did not reply. Check MONIFY_URL and your connection.' : error.message
    throw new Error(`${reason}\nIf you are not sure the order was placed, check your orders. To retry it safely, run the same command with: --request-id ${requestId}`)
  }
}

async function run(argv) {
  const args = [...argv]
  const json = args.includes('--json')
  if (json) args.splice(args.indexOf('--json'), 1)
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
  if (['help', '--help', '-h'].includes(command)) return console.log(HELP)
  if (!Object.hasOwn(commands, command)) throw new UsageError(`"${clean(command)}" is not a command. Run "node monify.mjs help" to see them all.`)
  const result = await commands[command]()
  if (json) console.log(JSON.stringify(result, null, 2))
  else show(result)
}

run(process.argv.slice(2)).catch((error) => {
  const offline = error instanceof TypeError || error?.name === 'TimeoutError'
  const message = offline ? 'Monify did not reply. Check MONIFY_URL and your connection.' : error?.message ?? 'Something went wrong.'
  console.error(message.split('\n').map(clean).join('\n'))
  process.exitCode = error instanceof UsageError ? 2 : 1
})
