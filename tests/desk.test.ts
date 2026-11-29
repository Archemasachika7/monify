import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPanel, DEFAULT_WORKSPACE, defaultPeer, PANELS, parseCommand, readWorkspace } from '../src/lib/desk'

test('ticker and code work in either order', () => {
  const expected = { kind: 'panel', code: 'VOL', symbol: 'TCS.NS' }
  assert.deepEqual(parseCommand('tcs vol'), expected)
  assert.deepEqual(parseCommand('  VOL   tcs '), expected)
  assert.deepEqual(parseCommand('MON'), { kind: 'panel', code: 'MON' })
  assert.deepEqual(parseCommand('INFY'), { kind: 'panel', symbol: 'INFY.NS' })
})

test('markets resolve clearly', () => {
  const symbol = (s: string) => (parseCommand(s) as { symbol?: string }).symbol
  assert.equal(symbol('NVDA GP'), 'NVDA')
  assert.equal(symbol('INFY US GP'), 'INFY')
  assert.equal(symbol('TCS IN GP'), 'TCS.NS')
  assert.equal(symbol('NIFTY VOL'), '^NSEI')
  assert.equal(symbol('M&M GP'), 'M&M.NS')
  assert.equal(symbol('BAJAJ-AUTO GP'), 'BAJAJ-AUTO.NS')
  assert.equal(symbol('500325.BO GP'), '500325.BO')
})

test('pairs, links, layouts and help', () => {
  assert.deepEqual(parseCommand('HDFCBANK ICICIBANK PAIR'), { kind: 'panel', code: 'PAIR', symbol: 'HDFCBANK.NS', peer: 'ICICIBANK.NS' })
  assert.deepEqual(parseCommand('AAPL MSFT PAIR'), { kind: 'panel', code: 'PAIR', symbol: 'AAPL', peer: 'MSFT' })
  assert.deepEqual(parseCommand('SBIN LAB'), { kind: 'link', code: 'LAB', symbol: 'SBIN.NS' })
  assert.deepEqual(parseCommand('layout 2'), { kind: 'layout', panes: 2 })
  assert.equal(parseCommand('?').kind, 'help')
})

test('bad input explains itself', () => {
  for (const bad of ['', '<script>', 'LAYOUT 3', 'TCS INFY', 'TCS TCS PAIR', 'A B C PAIR', 'constructor__']) {
    assert.equal(parseCommand(bad).kind, 'error', bad)
  }
})

test('a ticker moves unpinned panes only; a code changes the focused pane only', () => {
  const start = { ...DEFAULT_WORKSPACE, focus: 1, panes: DEFAULT_WORKSPACE.panes.map((p, i) => ({ ...p, pinned: i === 3, peer: i === 2 ? 'INFY.NS' : '' })) }
  const next = applyPanel(start, { kind: 'panel', symbol: 'TCS.NS', code: 'DIST' })
  assert.deepEqual(next.panes.map((p) => p.symbol), ['TCS.NS', 'TCS.NS', 'TCS.NS', 'RELIANCE.NS'])
  assert.deepEqual(next.panes.map((p) => p.code), ['CORR', 'DIST', 'VOL', 'MC'])
  assert.equal(next.panes[2].peer, '')
  // Typing into a pinned pane is a deliberate change, so it still applies there.
  assert.equal(applyPanel({ ...start, focus: 3 }, { kind: 'panel', symbol: 'SBIN.NS' }).panes[3].symbol, 'SBIN.NS')
})

test('saved workspaces are validated', () => {
  const saved = { ...DEFAULT_WORKSPACE, layout: 2 as const, focus: 0 }
  assert.deepEqual(readWorkspace(JSON.stringify(saved)), saved)
  assert.equal(readWorkspace(JSON.stringify({ ...saved, focus: 3 })).focus, 0)
  const badCode = JSON.stringify({ ...saved, panes: saved.panes.map((p) => ({ ...p, code: 'EVIL' })) })
  const badPanes = JSON.stringify({ ...saved, panes: [1, 2, 3, 4] })
  for (const bad of [null, '', '{', 'null', '{"layout":3}', badPanes, badCode]) {
    assert.deepEqual(readWorkspace(bad), DEFAULT_WORKSPACE)
  }
})

test('codes are unique and a peer is never the stock itself', () => {
  assert.equal(new Set(PANELS.map((p) => p.code)).size, PANELS.length)
  for (const s of ['TCS.NS', '^NSEI', '^NSEBANK', '^BSESN', 'SPY', 'AAPL', '^GSPC']) assert.notEqual(defaultPeer(s), s)
})
