import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { FIXTURE, fixtureText } from './engine/fixture'

// If this fails, the TypeScript models or the test data changed. Run `npx tsx tests/engine/write.ts`,
// then update the Rust engine until its tests pass.
test('the Rust engine is tested against the current TypeScript results', () => {
  const saved = readFileSync(FIXTURE, 'utf8').trim().split(/\r?\n/)
  const now = fixtureText().trim().split('\n')
  assert.equal(saved.length, now.length)
  now.forEach((line, i) => {
    const found = saved[i].split(' ')
    const wanted = line.split(' ')
    const name = wanted.slice(0, 2).join(' ')
    assert.equal(found.length, wanted.length, name)
    wanted.forEach((value, j) => {
      if (found[j] === value) return
      // Node versions can differ in the last digits of functions such as exp.
      const [a, b] = [Number(found[j]), Number(value)]
      assert.ok(Math.abs(a - b) <= 1e-12 + 1e-10 * Math.abs(b), `${name}, value ${j - 1}: saved ${found[j]}, now ${value}`)
    })
  })
})
