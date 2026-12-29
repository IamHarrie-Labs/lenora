// A visitor plays the fund's issuer: open a real test loan, take back every
// share behind it, and see what the lender receives. The wallets are throwaway.
import { ledgerTime } from './chain.js'
import {
  ONE,
  balances,
  borrow,
  getLoan,
  loseShares,
  postBid,
  postOffer,
  quote,
  setUpPeople,
  settleWhenDue,
  withdraw,
} from './lenora.js'

const TERMS = { interestBps: 100, feeBps: 50, price: (98n * ONE) / 100n }
const LOAN = { shares: 300n * ONE, principal: 250n * ONE }
const TERM = 60
export const EXPECTED = { ...LOAN, ...quote({ ...LOAN, ...TERMS }) }

const has = (key) => balances(key.publicKey())

/** Open the loan. What comes back is all the later steps need. */
export async function openLoan(onStep = () => {}) {
  onStep('Making three wallets…')
  const people = await setUpPeople()
  const { lender, buyer, borrower } = people
  onStep('Opening the loan…')
  const [offer, bid] = await Promise.all([
    postOffer(lender, { cash: LOAN.principal, term: TERM, ...TERMS }),
    postBid(buyer, { cash: EXPECTED.cover, ...TERMS }),
  ])
  const opened = await borrow(borrower, { offer: offer.value, bid: bid.value, ...LOAN })
  const [held, lent, { deadline }, now] = await Promise.all([
    has(borrower),
    has(lender),
    getLoan(opened.value),
    ledgerTime(),
  ])
  return {
    people,
    loan: opened.value,
    deadline: Number(deadline),
    // The same moment on this device's clock, which may not agree with the ledger's.
    ends: Date.now() + (Number(deadline) - now) * 1000,
    shares: held.shares,
    locked: held.locked,
    cash: lent.cash,
    openHash: opened.hash,
  }
}

// A connection can drop after a step has gone through, so the next two look at
// what is already done before they send anything.

/** The issuer removes every share the borrower has, pledged ones included. */
export async function takeBack({ people: { borrower } }) {
  const { shares } = await has(borrower)
  const taken = shares > 0n && (await loseShares(borrower, shares))
  return { shares: (await has(borrower)).shares, takeHash: taken.hash }
}

/** Wait for the deadline, close the loan, and read what reached the lender. */
export async function closeLoan({ people: { lender }, loan, deadline, cash }, onStep = () => {}) {
  onStep('Waiting for the deadline to pass…')
  while ((await ledgerTime()) <= deadline) await new Promise((r) => setTimeout(r, 2_000))
  onStep('Closing the loan and paying the lender…')
  const OPEN = 0
  if ((await getLoan(loan)).status === OPEN) await settleWhenDue(lender, loan)
  const collected = (await has(lender)).credit > 0n && (await withdraw(lender))
  return { paid: (await has(lender)).cash - cash, paidHash: collected.hash }
}
