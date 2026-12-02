/// <reference lib="webworker" />
// Runs user strategy code off the main thread. The page never evals user code; only this worker does,
// and the page can terminate it at any time (runaway loops, timeouts).

import { backtestStrategy, decide, helpers, type OnTick, type ScriptBar, type Tick } from './strategy'

let onTick: OnTick | null = null
let state: Record<string, unknown> = {}

function compile(code: string) {
  const factory = new Function('helpers', `"use strict";
    const { sma, ema, rsi, highest, lowest } = helpers;
    ${code}
    ;return typeof onTick === 'function' ? onTick : null;`)
  const compiled = factory(helpers) as OnTick | null
  if (!compiled) throw new Error('Your script must define a function named onTick(ctx).')
  return compiled
}

// Every reply has the ID of its request, so a late reply cannot be mistaken for the current one.
self.onmessage = (e: MessageEvent) => {
  const m = e.data
  const reply = (data: object) => self.postMessage({ ...data, id: m.id })
  try {
    if (m.type === 'init') {
      state = {}
      onTick = compile(m.code)
      reply({ type: 'ready' })
    } else if (m.type === 'warm') {
      // Run past bars so ctx.state is ready. Ignore any orders or messages.
      const closes: number[] = []
      for (const bar of m.bars as ScriptBar[]) {
        closes.push(bar.close)
        decide(onTick!, { ...m.tick as Tick, price: bar.close, time: bar.time, closes: [...closes] }, state)
      }
      reply({ type: 'ready' })
    } else if (m.type === 'tick') {
      reply({ type: 'tick', ...decide(onTick!, m.tick as Tick, state) })
    } else if (m.type === 'backtest') {
      reply({ type: 'backtest', ...backtestStrategy(compile(m.code), m.bars as ScriptBar[], m.cash, m.currency) })
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: (err as Error).message, id: m.id })
  }
}
