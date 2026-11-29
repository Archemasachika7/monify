// Rebuilds the test data that the Rust engine must match. Run it after changing src/lib/quant.ts.
import { writeFileSync } from 'node:fs'
import { FIXTURE, fixtureText } from './fixture'

const text = fixtureText()
writeFileSync(FIXTURE, text)
console.log(`Saved ${text.split('\n').length - 2} lines, ${(text.length / 1e3).toFixed(0)} KB`)
