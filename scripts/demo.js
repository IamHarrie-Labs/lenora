// Runs the whole Lenora story on Stellar testnet: one loan repaid, three
// defaulted, and the same missed loan with an ordinary lender.
// Every step is a real transaction. Exits with an error if anything is off.
// With --save, it records the transactions that `npm run verify` checks.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { addr, call, contractUrl, i128, ledgerTime, newWallet, txUrl } from '../web/src/chain.js'
import {
  NOT_APPROVED,
  ONE,
  STATUS,
  balances,
  borrow,
  deliver,
  getLoan,
  ids,
  loseApproval,
  loseShares,
  ordinaryBorrow,
  ordinaryClaim,
  ordinaryLend,
  postBid,
  postOffer,
  quote,
  regainApproval,
  repay,
  repayPart,
  setUpPeople,
  settle,
  show,
  tryToMoveLocked,
  withdraw,
} from '../web/src/lenora.js'

const transactions = []
/** Say what happened. A `claim` marks a transaction worth keeping as proof. */
function step(text, hash, claim, refused) {
  console.log(`  ✓ ${text}${hash ? `\n    ${txUrl(hash)}` : ''}`)
  if (claim) transactions.push({ claim, hash, ...(refused && { refused }) })
}
const TERMS = { interestBps: 100, feeBps: 50, price: (98n * ONE) / 100n }
const SMALL = { shares: 200n * ONE, principal: 150n * ONE }
const ORDINARY = { shares: 100n * ONE, principal: 90n * ONE, due: (909n * ONE) / 10n }
const LOAN = { shares: 600n * ONE, principal: 550n * ONE }
const TAKEN = { shares: 400n * ONE, principal: 350n * ONE }
const TERM = 60

console.log(`\nLenora on Stellar testnet\n${contractUrl(ids.lenora)}\n`)
console.log('Setting up four throwaway wallets (about 30 seconds)')
const [{ lender, buyer, borrower }, unlucky] = await Promise.all([
  setUpPeople(),
  newWallet().then(async (key) => {
    await call(key, ids.faucet, 'join', addr(key.publicKey()))
    return key
  }),
])
const [lenderId, buyerId, borrowerId] = [lender, buyer, borrower].map((k) => k.publicKey())
const start = await balances(borrowerId)
assert.equal(start.shares, 1_000n * ONE)
assert.equal((await balances(lenderId)).approved, false)
step(`Borrower holds ${show(start.shares, 0)} fund shares. The lender is not approved to hold any.`)

async function openLoan({ shares, principal }, term, { who = borrower, claim } = {}) {
  const cover = (shares * TERMS.price) / ONE
  const [offer, bid] = await Promise.all([
    postOffer(lender, { cash: principal, term, ...TERMS }),
    postBid(buyer, { cash: cover, ...TERMS }),
  ])
  step(`Lender locked ${show(principal, 0)} dollars`, offer.hash)
  step(`Approved buyer locked ${show(cover, 0)} dollars to back the loan`, bid.hash)
  const loan = await borrow(who, { offer: offer.value, bid: bid.value, shares, principal })
  step(
    `Borrower signed once: ${show(shares, 0)} shares locked and dollars received together`,
    loan.hash,
    claim,
  )
  return loan.value
}

const statusOf = async (loan) => STATUS[(await getLoan(loan)).status]

console.log('\n1. A loan that is repaid')
const q = quote({ ...LOAN, ...TERMS })
const first = await openLoan(LOAN, 3_600, {
  claim: 'One signature locks the shares and delivers the dollars',
})
let now = await balances(borrowerId)
assert.equal(now.shares, start.shares)
assert.equal(now.locked, LOAN.shares)
assert.equal(now.cash, start.cash + q.received)
step(
  `All ${show(now.shares, 0)} shares are still in the borrower's wallet, ${show(now.locked, 0)} of them locked`,
)

const attempt = await tryToMoveLocked(borrower, buyerId, 401n * ONE)
assert.equal(attempt.refused, true)
step(
  'Borrower tried to move a locked share. Stellar refused.',
  attempt.hash,
  "A locked share can't be moved, so this transfer was refused",
  true,
)

const part = await repayPart(borrower, first, q.due / 2n)
now = await balances(borrowerId)
assert.equal(now.locked, LOAN.shares / 2n)
step(
  `Paid back half, and ${show(LOAN.shares / 2n, 0)} shares unlocked at once`,
  part.hash,
  'Paying back half of a loan unlocks half of the shares',
)

const repaid = await repay(borrower, first)
now = await balances(borrowerId)
assert.equal(now.locked, 0n)
assert.equal(now.shares, start.shares)
step(
  `Repaid the rest of the ${show(q.due)} dollars and every share unlocked`,
  repaid.hash,
  'Repaying unlocks every share',
)

console.log('\n2. Three loans that are not repaid')
const q2 = quote({ ...SMALL, ...TERMS })
const second = await openLoan(LOAN, TERM)
const third = await openLoan(SMALL, TERM)
const q3 = quote({ ...TAKEN, ...TERMS })
const fourth = await openLoan(TAKEN, TERM, { who: unlucky })
const everyShare = (await balances(unlucky.publicKey())).shares
const taken = await loseShares(unlucky, everyShare)
assert.equal((await balances(unlucky.publicKey())).shares, 0n)
step(
  `The fund's issuer took back all ${show(everyShare, 0)} of that borrower's shares, pledged ones included`,
  taken.hash,
  'The issuer takes back every share pledged for a loan',
)

console.log('\n3. The same missed loan, with an ordinary lender')
const lent = await ordinaryLend(lender, { ...ORDINARY, term: TERM })
const ordinary = lent.value
step(`Lender locked ${show(ORDINARY.principal, 0)} dollars in an ordinary loan contract`, lent.hash)
const handedOver = await ordinaryBorrow(borrower, ordinary)
now = await balances(borrowerId)
assert.equal(now.shares, start.shares - ORDINARY.shares)
step(`${show(ORDINARY.shares, 0)} shares left the borrower's wallet and the dollars arrived`, handedOver.hash)
const lateBy = (await ledgerTime()) + TERM + 5
process.stdout.write('  … waiting for every deadline')
while ((await ledgerTime()) <= lateBy) {
  await new Promise((r) => setTimeout(r, 3_000))
  process.stdout.write('.')
}
console.log()
const refused = await ordinaryClaim(lender, borrower, ordinary)
assert.equal(refused.refused, true)
assert.equal(refused.code, NOT_APPROVED)
assert.equal((await balances(lenderId)).shares, 0n)
step(
  "Lender tried to collect the shares. The fund refused: the lender isn't approved.",
  refused.hash,
  'An ordinary lender is refused the shares and gets nothing',
  true,
)
step('The lender got nothing back from this loan. The shares are stuck in the contract.')

console.log('\n4. The missed Lenora loans')
const settled = await settle(lender, second)
assert.equal(await statusOf(second), 'Defaulted')
now = await balances(borrowerId)
assert.equal((await balances(buyerId)).shares, LOAN.shares)
assert.equal(now.shares, start.shares - LOAN.shares - ORDINARY.shares)
assert.equal(now.locked, SMALL.shares)
step(
  `The buyer got ${show(LOAN.shares, 0)} shares. The other loan's lock didn't move.`,
  settled.hash,
  'After the deadline, the approved buyer gets the shares',
)

console.log('\n5. The loan whose shares were taken back')
const empty = await settle(lender, fourth)
assert.equal(await statusOf(fourth), 'Defaulted')
assert.equal((await balances(buyerId)).shares, LOAN.shares)
step(
  "Loan closed. There were no shares to deliver, and the buyer's cash still repaid the lender in full.",
  empty.hash,
  'With every pledged share gone, the lender is still repaid in full',
)

console.log('\n6. The buyer loses issuer approval before the last loan is closed')
const left = await loseApproval(buyer)
assert.equal((await balances(buyerId)).approved, false)
step('Buyer is no longer allowed to receive shares', left.hash)
const stuck = await settle(lender, third)
assert.equal(await statusOf(third), 'Awaiting delivery')
assert.equal((await balances(borrowerId)).locked, SMALL.shares)
step(
  'Loan closed anyway. The shares stay locked, waiting for the buyer.',
  stuck.hash,
  "A buyer who lost approval doesn't hold up the lender",
)
const paid = await withdraw(lender)
assert.equal(paid.value, q.due * 2n + q2.due + q3.due)
step(
  `Lender collected ${show(paid.value)} dollars: all four Lenora loans, in full, with interest`,
  paid.hash,
  'The lender collects all four loans in full, without ever being approved',
)
const back = await regainApproval(buyer)
step('Buyer is approved again', back.hash)
const delivered = await deliver(borrower, third)
assert.equal(await statusOf(third), 'Defaulted')
assert.equal((await balances(buyerId)).shares, LOAN.shares + SMALL.shares)
step(
  `Buyer received their ${show(SMALL.shares, 0)} shares`,
  delivered.hash,
  'The shares are delivered once the buyer is approved again',
)

console.log('\n7. What the borrower keeps')
now = await balances(borrowerId)
assert.equal(now.locked, 0n)
assert.equal(now.shares, start.shares - LOAN.shares - SMALL.shares - ORDINARY.shares)
const free = await call(borrower, ids.fund, 'transfer', addr(borrowerId), addr(buyerId), i128(now.shares))
step(
  `The ${show(now.shares, 0)} shares never pledged still move freely`,
  free.hash,
  'Shares that were never pledged stay free',
)
const surplus = await withdraw(borrower)
assert.equal(surplus.value, q.surplus + q2.surplus)
step(`Borrower collected the ${show(surplus.value)} dollars left over`, surplus.hash)

if (process.argv.includes('--save')) {
  writeFileSync(
    'deployments/proof.json',
    JSON.stringify({ at: new Date().toISOString(), transactions }, null, 2) + '\n',
  )
  console.log('\nSaved to deployments/proof.json')
}
console.log('\nAll checks passed.\n')
