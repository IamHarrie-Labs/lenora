// Runs the ordinary loan against Lenora on testnet and saves the result that
// the website shows before a visitor makes their own run.
import { writeFileSync } from 'node:fs'
import { compareLoans } from '../web/src/compare.js'

const result = await compareLoans((step) => console.log(step))
const text = JSON.stringify(
  { at: new Date().toISOString(), ...result },
  (_, v) => (typeof v === 'bigint' ? String(v) : v),
  2,
)
writeFileSync('web/src/recorded.json', text + '\n')
console.log(text)
