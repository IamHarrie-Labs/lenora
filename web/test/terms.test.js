import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayName } from '../src/format.js'
import { ONE } from '../src/money.js'
import { mostFor, priceUp, reach, usual } from '../src/terms.js'

const offer = { cash: 1_000n * ONE, interest_bps: 15, term_secs: 604_800n }
const bid = { cash: 1_000n * ONE, price: 9_800_000n, fee_bps: 50 }

test('the most you can borrow is what the shares cover', () => {
  assert.equal(reach(100n * ONE, offer, bid), mostFor(100n * ONE, offer, bid))
  assert.ok(priceUp(100n * ONE, reach(100n * ONE, offer, bid), offer, bid).covered)
})

test('it never passes what the lender or the buyer has', () => {
  assert.equal(reach(5_000n * ONE, { ...offer, cash: 50n * ONE }, bid), 50n * ONE)
  const small = { ...bid, cash: 98n * ONE }
  assert.equal(reach(5_000n * ONE, offer, small), mostFor(100n * ONE, offer, small))
})

test('it is nothing without shares, a lender or a buyer', () => {
  assert.equal(reach(0n, offer, bid), 0n)
  assert.equal(reach(ONE, undefined, bid), 0n)
  assert.equal(reach(ONE, offer, undefined), 0n)
})

test('the usual length is the first that lasts a day', () => {
  const short = { term_secs: 300n }
  assert.equal(usual([short, offer]), offer)
  assert.equal(usual([short]), short)
  assert.equal(usual([]), undefined)
})

test('days are named from now', () => {
  const now = new Date(2026, 11, 28, 12).getTime()
  assert.equal(dayName(now - 3_600_000, now), 'Today')
  assert.equal(dayName(now - 86_400_000, now), 'Yesterday')
  assert.equal(dayName(now - 3 * 86_400_000, now), '25 Dec 2026')
})
