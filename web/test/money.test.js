// The website's sums against the contract's. The numbers in the first test are
// the ones contracts/lenora/src/test.rs checks.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterPart, ONE, outstanding, quote, show } from '../src/money.js'
import { buyers, lengths, mostFor, priceUp } from '../src/terms.js'

const cents = (n) => (BigInt(n) * ONE) / 100n

/** Small repeatable random numbers, so a failure can be run again. */
function dice(seed) {
  let state = BigInt(seed)
  return (max) => {
    state = (state * 6_364_136_223_846_793_005n + 1_442_695_040_888_963n) % 2n ** 64n
    return (state >> 33n) % BigInt(max)
  }
}

test('a loan costs what the contract says it costs', () => {
  const q = quote({
    shares: 100n * ONE,
    principal: 90n * ONE,
    interestBps: 100,
    price: cents(98),
    feeBps: 50,
  })
  assert.deepEqual(q, {
    cover: 98n * ONE,
    due: cents(9_090),
    fee: cents(49),
    received: 90n * ONE - cents(49),
    surplus: 98n * ONE - cents(9_090),
    covered: true,
  })
})

test('interest and fees round against the borrower, as they do in the contract', () => {
  const q = quote({ shares: 3n, principal: 1n, interestBps: 1, price: ONE, feeBps: 1 })
  assert.equal(q.due, 2n)
  assert.equal(q.fee, 1n)
})

test('the most someone can borrow is the exact limit the contract enforces', () => {
  const offer = { cash: 1_000n * ONE, interest_bps: 100 }
  const bid = { price: cents(98), fee_bps: 50 }
  assert.equal(mostFor(100n * ONE, offer, bid), 970_297_029n)
})

test('the limit is always covered, and one unit more never is', () => {
  const next = dice(7)
  for (let i = 0; i < 5_000; i++) {
    const shares = 1n + next(10_000n * ONE)
    const offer = { cash: 10n ** 30n, interest_bps: Number(next(10_001)) }
    const bid = { price: 1n + next(3n * ONE), fee_bps: Number(next(1_000)) }
    const most = mostFor(shares, offer, bid)
    if (most > 0n) assert.ok(priceUp(shares, most, offer, bid).covered, `round ${i}`)
    assert.ok(!priceUp(shares, most + 1n, offer, bid).covered, `round ${i}`)
  }
})

test('paying half unlocks half, as the contract does', () => {
  const loan = {
    shares: 100n * ONE,
    price: cents(98),
    principal: 90n * ONE,
    due: cents(9_090),
    paid: 0n,
  }
  const half = afterPart(loan, cents(4_545))
  assert.deepEqual(half, { due: cents(4_545), shares: 50n * ONE, freed: 50n * ONE, cover: 49n * ONE })
  assert.deepEqual(afterPart(loan, loan.due), { due: 0n, shares: 0n, freed: 100n * ONE, cover: 0n })
  assert.deepEqual(outstanding(loan), { lent: 90n * ONE, interest: cents(90) })
  assert.deepEqual(outstanding({ ...loan, due: half.due, paid: cents(4_545) }), {
    lent: 45n * ONE,
    interest: cents(45),
  })
})

test('whatever part is paid, the buyer’s cash covers the rest', () => {
  const next = dice(11)
  for (let i = 0; i < 5_000; i++) {
    const shares = 1_000n + next(1_000n * ONE)
    const price = 1n + next(3n * ONE)
    const cover = (shares * price) / ONE
    if (cover < 3n) continue
    // As much as can be owed, so there is no room for a mistake.
    let loan = { shares, price, due: cover }
    for (let n = 0; n < 5 && loan.due > 1n; n++) {
      const left = afterPart(loan, 1n + next(loan.due - 1n))
      assert.ok(left.cover >= left.due && left.shares <= loan.shares, `round ${i}`)
      loan = { ...left, price }
    }
  }
})

test('nobody can borrow more than the lender has left', () => {
  const bid = { price: ONE, fee_bps: 0 }
  assert.equal(mostFor(100n * ONE, { cash: 5n * ONE, interest_bps: 0 }, bid), 5n * ONE)
})

test('no terms or no shares means nothing to borrow', () => {
  const offer = { cash: ONE, interest_bps: 0 }
  const bid = { price: ONE, fee_bps: 0 }
  assert.equal(mostFor(ONE, null, bid), 0n)
  assert.equal(mostFor(ONE, offer, undefined), 0n)
  assert.equal(mostFor(0n, offer, bid), 0n)
  assert.equal(mostFor(null, offer, bid), 0n)
})

test('each loan length shows its cheapest lender who still has cash', () => {
  const offer = (lender, term_secs, interest_bps, cash) => ({ lender, term_secs, interest_bps, cash })
  const list = [
    offer('a', 60n, 90, 5n),
    offer('b', 60n, 40, 0n),
    offer('c', 60n, 50, 5n),
    offer('d', 60n, 50, 9n),
    offer('me', 60n, 1, 9n),
    offer('e', 30n, 70, 5n),
  ]
  assert.deepEqual(
    lengths(list, 'me').map((o) => o.lender),
    ['e', 'd'],
  )
})

test('each price shows its cheapest buyer, best price first, three at most', () => {
  const bid = (buyer, price, fee_bps, cash = 5n) => ({ buyer, price, fee_bps, cash })
  const list = [
    bid('a', 9n, 5),
    bid('b', 9n, 3),
    bid('c', 8n, 1),
    bid('me', 99n, 0),
    bid('d', 7n, 1),
    bid('e', 6n, 1),
    bid('f', 10n, 1, 0n),
  ]
  assert.deepEqual(
    buyers(list, 'me').map((b) => b.buyer),
    ['b', 'c', 'd'],
  )
})

test('amounts read the way people write them', () => {
  assert.equal(show(12_345_678_900n), '1,234.57')
  assert.equal(show(600n * ONE, 0), '600')
})
