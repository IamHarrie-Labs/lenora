// Runs the whole Lenora story on Stellar testnet: one loan repaid, one defaulted.
// Every step is a real transaction. Exits with an error if anything is off.
import assert from 'node:assert/strict'
import { addr, call, contractUrl, i128, ledgerTime, txUrl } from '../web/src/chain.js'
import {
  ONE, STATUS, balances, borrow, getLoan, ids, postBid, postOffer, quote, repay, setUpPeople,
  settle, show, tryToMoveLocked, withdraw,
} from '../web/src/lenora.js'

const step = (text, hash) => console.log(`  ✓ ${text}${hash ? `\n    ${txUrl(hash)}` : ''}`)
const TERMS = { interestBps: 100, feeBps: 50, price: (98n * ONE) / 100n }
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

async function openLoan(term) {
  const [offer, bid] = await Promise.all([
    postOffer(lender, { cash: LOAN.principal, term, ...TERMS }),
    postBid(buyer, { cash: 588n * ONE, ...TERMS }),
  ])
  step('Lender locked 550 dollars', offer.hash)
  step('Approved buyer locked 588 dollars to back the loan', bid.hash)
  const loan = await borrow(borrower, { offer: offer.value, bid: bid.value, ...LOAN })
  step('Borrower signed once: shares locked and dollars received together', loan.hash)
  return loan.value
}

const q = quote({ ...LOAN, ...TERMS })

console.log('\n1. A loan that is repaid')
const first = await openLoan(3_600)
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

console.log('\n2. A loan that is not repaid')
const second = await openLoan(TERM)
const { deadline } = await getLoan(borrowerId, second)
process.stdout.write('  … waiting for the deadline')
while ((await ledgerTime()) <= Number(deadline)) {
  await new Promise((r) => setTimeout(r, 3_000))
  process.stdout.write('.')
}
console.log()
const settled = await settle(lender, second)
const loan = await getLoan(borrowerId, second)
assert.equal(STATUS[loan.status], 'Defaulted')
now = await balances(borrowerId)
assert.equal((await balances(buyerId)).shares, LOAN.shares)
assert.equal(now.shares, start.shares - LOAN.shares)
assert.equal(now.locked, 0n)
assert.equal(now.credit, q.surplus)
step(`Deadline passed: the buyer got ${show(LOAN.shares, 0)} shares`, settled.hash)
const free = await call(borrower, ids.fund, 'transfer', addr(borrowerId), addr(buyerId), i128(now.shares))
step(`The borrower's other ${show(now.shares, 0)} shares were never touched and still move freely`, free.hash)

const paid = await withdraw(lender)
assert.equal(paid.value, q.due * 2n)
step(`Lender collected ${show(paid.value)} dollars: both loans, in full, with interest`, paid.hash)
const surplus = await withdraw(borrower)
step(`Borrower collected the ${show(surplus.value)} dollars left over`, surplus.hash)

console.log('\nAll checks passed.\n')
