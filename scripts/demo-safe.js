// The same loan, for an ordinary Stellar asset whose pledged shares wait in a
// safe of the borrower's own. One loan is repaid, one is missed, and one loses
// every pledged share to the issuer. Every step is a real testnet transaction,
// and the script stops with an error if anything is off.
//
// It uses a test copy of USTRY. Name another fund to use that instead. With
// --save, it records the transactions that `npm run verify` checks.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { addAsset, contractUrl, ledgerTime, newWallet, txUrl } from '../web/src/chain.js'
import { fundById, funds } from '../web/src/funds.js'
import {
  ONE,
  STATUS,
  balances,
  borrow,
  getLoan,
  getTestDollars,
  getTestShares,
  losePledged,
  postBid,
  postOffer,
  quote,
  repay,
  settle,
  show,
  withdraw,
} from '../web/src/lenora.js'

const name = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'USTRY'
const fund = fundById(name)
if (fund.id !== name || !fund.desk)
  throw new Error(`Choose one of ${funds.filter((f) => f.desk).map((f) => f.id)}.`)

const transactions = []
/** Say what happened. A `claim` marks a transaction worth keeping as proof. */
function step(text, hash, claim) {
  console.log(`  ✓ ${text}${hash ? `\n    ${txUrl(hash)}` : ''}`)
  if (claim) transactions.push({ claim, hash })
}
const TERMS = { interestBps: 100, feeBps: 50, price: (106n * ONE) / 100n, fund }
const LOAN = { shares: 400n * ONE, principal: 400n * ONE }
const TERM = 60
const q = quote({ ...LOAN, ...TERMS })
const statusOf = async (loan) => STATUS[(await getLoan(loan)).status]

console.log(`\nLenora for a test copy of ${name}\n${contractUrl(fund.lenora)}\n`)
console.log('Setting up four throwaway wallets')
const [lender, buyer, borrower, unlucky] = await Promise.all(
  Array.from({ length: 4 }, async (_, i) => {
    const key = await newWallet()
    await getTestDollars(key, 2_000n * ONE)
    if (i === 1) await addAsset(key, fund)
    if (i > 1) await getTestShares(key, fund, { add: true })
    return key
  }),
)
const now = (key) => balances(key.publicKey(), fund)
const start = await now(borrower)
assert.equal(start.shares, 1_000n * ONE)
assert.equal((await now(lender)).needsAsset, true)
step(`Two borrowers hold ${show(start.shares, 0)} ${name} each. The lender's wallet can't hold any.`)

const [offer, bid] = await Promise.all([
  postOffer(lender, { cash: LOAN.principal * 3n, term: BigInt(TERM), ...TERMS }),
  postBid(buyer, { cash: q.cover * 3n, ...TERMS }),
])
step('Lender and buyer locked the dollars for three loans', bid.hash)
const open = (who) => borrow(who, { offer: offer.value, bid: bid.value, ...LOAN })

console.log('\n1. A loan that is repaid')
const first = await open(borrower)
let held = await now(borrower)
assert.equal(held.locked, LOAN.shares)
assert.equal(held.free, start.free - LOAN.shares)
assert.equal(held.cash, start.cash + q.received)
step(
  `One signature moved ${show(LOAN.shares, 0)} ${name} into the borrower's own safe and paid out the loan`,
  first.hash,
  `One signature moves ${name} into the borrower's own safe and delivers the dollars`,
)
console.log(`    The safe is ${contractUrl(held.safe)}`)
const repaid = await repay(borrower, first.value)
held = await now(borrower)
assert.deepEqual([held.free, held.locked], [start.free, 0n])
step(
  `Repaid ${show(q.due)} dollars and every ${name} came back`,
  repaid.hash,
  `Repaying brings every ${name} back from the safe`,
)

console.log('\n2. Two loans that are not repaid')
const [missed, emptied] = await Promise.all([open(borrower), open(unlucky)])
assert.notEqual((await now(unlucky)).safe, held.safe)
const taken = await losePledged(unlucky, fund, LOAN.shares)
assert.equal((await now(unlucky)).locked, 0n)
assert.equal((await now(borrower)).locked, LOAN.shares)
step(
  `The issuer took every pledged ${name} from one safe. The other borrower's safe is untouched.`,
  taken.hash,
  `The issuer empties one borrower's safe, and no other`,
)
const { deadline } = await getLoan(emptied.value)
process.stdout.write('  … waiting for the deadline')
while ((await ledgerTime()) <= Number(deadline) + 5) {
  await new Promise((r) => setTimeout(r, 3_000))
  process.stdout.write('.')
}
console.log()
const [sold, empty] = await Promise.all([settle(borrower, missed.value), settle(unlucky, emptied.value)])
assert.equal((await now(buyer)).shares, LOAN.shares)
assert.deepEqual(await Promise.all([missed, emptied].map((l) => statusOf(l.value))), [
  'Defaulted',
  'Defaulted',
])
step(
  `The buyer got ${show(LOAN.shares, 0)} ${name} from the safe`,
  sold.hash,
  `After the deadline, the buyer gets the ${name} in the safe`,
)
step(
  "The emptied loan closed too, and the buyer's cash repaid its lender",
  empty.hash,
  'With the safe empty, the loan still closes and the lender is repaid',
)
const paid = await withdraw(lender, fund)
assert.equal(paid.value, q.due * 3n)
step(
  `Lender collected ${show(paid.value)} dollars: all three loans, in full, with interest`,
  paid.hash,
  `The lender collects all three loans in full, with a wallet that can't hold ${name}`,
)
const surplus = await withdraw(borrower, fund)
assert.equal(surplus.value, q.surplus)
step(`Borrower collected the ${show(surplus.value)} dollars left over`, surplus.hash)

if (process.argv.includes('--save')) {
  const record = { at: new Date().toISOString(), fund: name, transactions }
  writeFileSync('deployments/proof-safe.json', JSON.stringify(record, null, 2) + '\n')
  console.log('\nSaved to deployments/proof-safe.json')
}
console.log('\nAll checks passed.\n')
