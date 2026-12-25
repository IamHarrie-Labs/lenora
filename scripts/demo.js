// Runs the whole Lenora story on Stellar testnet: one loan repaid, two defaulted.
// Every step is a real transaction. Exits with an error if anything is off.
import assert from 'node:assert/strict'
import { addr, call, contractUrl, i128, ledgerTime, txUrl } from '../web/src/chain.js'
import {
  ONE, STATUS, balances, borrow, deliver, getLoan, ids, loseApproval, postBid, postOffer, quote,
  regainApproval, repay, setUpPeople, settle, show, tryToMoveLocked, withdraw,
} from '../web/src/lenora.js'

const step = (text, hash) => console.log(`  ✓ ${text}${hash ? `\n    ${txUrl(hash)}` : ''}`)
const TERMS = { interestBps: 100, feeBps: 50, price: (98n * ONE) / 100n }
const SMALL = { shares: 300n * ONE, principal: 250n * ONE }
const LOAN = { shares: 600n * ONE, principal: 550n * ONE }
const TERM = 60

console.log(`\nLenora on Stellar testnet\n${contractUrl(ids.lenora)}\n`)
console.log('Setting up three throwaway wallets (about 30 seconds)')
const { lender, buyer, borrower } = await setUpPeople()
const [lenderId, buyerId, borrowerId] = [lender, buyer, borrower].map((k) => k.publicKey())
const start = await balances(borrowerId)
assert.equal(start.shares, 1_000n * ONE)
assert.equal((await balances(lenderId)).approved, false)
step(`Borrower holds ${show(start.shares, 0)} fund shares. The lender is not approved to hold any.`)

async function openLoan({ shares, principal }, term) {
  const cover = (shares * TERMS.price) / ONE
  const [offer, bid] = await Promise.all([
    postOffer(lender, { cash: principal, term, ...TERMS }),
    postBid(buyer, { cash: cover, ...TERMS }),
  ])
  step(`Lender locked ${show(principal, 0)} dollars`, offer.hash)
  step(`Approved buyer locked ${show(cover, 0)} dollars to back the loan`, bid.hash)
  const loan = await borrow(borrower, { offer: offer.value, bid: bid.value, shares, principal })
  step(`Borrower signed once: ${show(shares, 0)} shares locked and dollars received together`, loan.hash)
  return loan.value
}

const statusOf = async (loan) => STATUS[(await getLoan(borrowerId, loan)).status]

console.log('\n1. A loan that is repaid')
const q = quote({ ...LOAN, ...TERMS })
const first = await openLoan(LOAN, 3_600)
let now = await balances(borrowerId)
assert.equal(now.shares, start.shares)
assert.equal(now.locked, LOAN.shares)
assert.equal(now.cash, start.cash + q.received)
step(`All ${show(now.shares, 0)} shares are still in the borrower's wallet, ${show(now.locked, 0)} of them locked`)

const attempt = await tryToMoveLocked(borrower, buyerId, 401n * ONE)
assert.equal(attempt.refused, true)
step('Borrower tried to move a locked share. Stellar refused.', attempt.hash)

const repaid = await repay(borrower, first)
now = await balances(borrowerId)
assert.equal(now.locked, 0n)
assert.equal(now.shares, start.shares)
step(`Repaid ${show(q.due)} dollars and every share unlocked`, repaid.hash)

console.log('\n2. Two loans that are not repaid')
const q2 = quote({ ...SMALL, ...TERMS })
const second = await openLoan(LOAN, TERM)
const third = await openLoan(SMALL, TERM)
const { deadline } = await getLoan(borrowerId, third)
process.stdout.write('  … waiting for the deadline')
while ((await ledgerTime()) <= Number(deadline)) {
  await new Promise((r) => setTimeout(r, 3_000))
  process.stdout.write('.')
}
console.log()
const settled = await settle(lender, second)
assert.equal(await statusOf(second), 'Defaulted')
now = await balances(borrowerId)
assert.equal((await balances(buyerId)).shares, LOAN.shares)
assert.equal(now.shares, start.shares - LOAN.shares)
assert.equal(now.locked, SMALL.shares)
step(`Deadline passed: the buyer got ${show(LOAN.shares, 0)} shares. The other loan's lock didn't move.`, settled.hash)

console.log('\n3. The buyer loses issuer approval before the last loan is closed')
const left = await loseApproval(buyer)
assert.equal((await balances(buyerId)).approved, false)
step('Buyer is no longer allowed to receive shares', left.hash)
const stuck = await settle(lender, third)
assert.equal(await statusOf(third), 'Awaiting delivery')
assert.equal((await balances(borrowerId)).locked, SMALL.shares)
step('Loan closed anyway. The shares stay locked, waiting for the buyer.', stuck.hash)
const paid = await withdraw(lender)
assert.equal(paid.value, q.due * 2n + q2.due)
step(`Lender collected ${show(paid.value)} dollars: all three loans, in full, with interest`, paid.hash)
const back = await regainApproval(buyer)
step('Buyer is approved again', back.hash)
const delivered = await deliver(borrower, third)
assert.equal(await statusOf(third), 'Defaulted')
assert.equal((await balances(buyerId)).shares, LOAN.shares + SMALL.shares)
step(`Buyer received their ${show(SMALL.shares, 0)} shares`, delivered.hash)

console.log('\n4. What the borrower keeps')
now = await balances(borrowerId)
assert.equal(now.locked, 0n)
assert.equal(now.shares, start.shares - LOAN.shares - SMALL.shares)
const free = await call(borrower, ids.fund, 'transfer', addr(borrowerId), addr(buyerId), i128(now.shares))
step(`The ${show(now.shares, 0)} shares never pledged still move freely`, free.hash)
const surplus = await withdraw(borrower)
assert.equal(surplus.value, q.surplus + q2.surplus)
step(`Borrower collected the ${show(surplus.value)} dollars left over`, surplus.hash)

console.log('\nAll checks passed.\n')
