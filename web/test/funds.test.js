// Several funds share one website, so nothing meant for one may reach another.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addressOf } from '../src/chain.js'
import { fundById, fundOf, funds, mainFund } from '../src/funds.js'
import { borrow } from '../src/lenora.js'
import { forFund, idKey } from '../src/market.js'

const owner = 'GDHBIHZ4GPO4EVIQP6PVWXVL2OVFISBPXMVJFK2HZJF7DQU7IYQU5OKH'

test('every fund has contracts of its own', () => {
  assert.ok(funds.length >= 3)
  const used = funds.flatMap((f) => [f.lenora, f.token, f.safes].filter(Boolean))
  assert.equal(new Set(used).size, used.length)
  assert.equal(fundById('no such fund'), mainFund)
  for (const f of funds) assert.equal(fundOf({ at: f.lenora }), f)
})

test('the first loan of one fund is never mistaken for the first loan of another', () => {
  const keys = funds.map((f) => idKey({ at: f.lenora, owner, n: 1 }))
  assert.equal(new Set(keys).size, funds.length)
})

test('a borrower only sees terms for the fund on screen, and all of their loans', () => {
  const each = funds.map((f) => ({ id: { at: f.lenora, owner, n: 1 } }))
  const seen = forFund({ offers: each, bids: each, loans: each }, funds[1])
  assert.deepEqual([seen.offers, seen.bids, seen.loans], [[each[1]], [each[1]], each])
})

test('an offer and a buyer for different funds are refused before anything is signed', async () => {
  const [offer, bid] = funds.map((f) => ({ at: f.lenora, owner, n: 1 }))
  await assert.rejects(borrow({}, { offer, bid, shares: 1n, principal: 1n }), /different funds/)
})

test('a contract’s address is known before it exists', () => {
  assert.match(addressOf(owner, new Uint8Array(32)), /^C[A-Z2-7]{55}$/)
  assert.notEqual(addressOf(owner, new Uint8Array(32)), addressOf(owner, new Uint8Array(32).fill(1)))
})
