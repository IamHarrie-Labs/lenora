// The same missed loan, twice: with an ordinary lender and with Lenora.
import { ledgerTime } from './chain.js'
import {
  NOT_APPROVED,
  ONE,
  balances,
  borrow,
  getLoan,
  ordinaryBorrow,
  ordinaryClaim,
  ordinaryLend,
  postBid,
  postOffer,
  quote,
  setUpPeople,
  settle,
  withdraw,
} from './lenora.js'

const TERMS = { interestBps: 100, feeBps: 50, price: (98n * ONE) / 100n }
const TERM = 60
export const LOAN = { shares: 300n * ONE, principal: 250n * ONE }
export const EXPECTED = quote({ ...LOAN, ...TERMS })

/**
 * Open both loans, miss both deadlines and try to close both. Returns what each
 * lender ended up with, read back from the network, and the transactions.
 */
export async function compareLoans(onStep) {
  onStep('Making three wallets…')
  const { lender, buyer, borrower } = await setUpPeople()
  const [lenderId, borrowerId] = [lender.publicKey(), borrower.publicKey()]

  onStep('Opening both loans…')
  const lent = await ordinaryLend(lender, { ...LOAN, due: EXPECTED.due, term: TERM })
  const [offer, bid] = await Promise.all([
    postOffer(lender, { cash: LOAN.principal, term: TERM, ...TERMS }),
    postBid(buyer, { cash: EXPECTED.cover, ...TERMS }),
  ])
  const start = await balances(borrowerId)
  const handedOver = await ordinaryBorrow(borrower, lent.value)
  const left = start.shares - (await balances(borrowerId)).shares
  const locked = await borrow(borrower, { offer: offer.value, bid: bid.value, ...LOAN })
  const kept = (await balances(borrowerId)).locked

  const { deadline } = await getLoan(locked.value)
  onStep('Letting both deadlines pass, about a minute…')
  while ((await ledgerTime()) <= Number(deadline)) await new Promise((r) => setTimeout(r, 3000))

  onStep('Closing both loans…')
  const before = await balances(lenderId)
  const claim = await ordinaryClaim(lender, borrower, lent.value)
  if (!claim.refused || claim.code !== NOT_APPROVED)
    throw new Error('The ordinary claim ended in an unexpected way.')
  const afterClaim = await balances(lenderId)
  const closed = await settle(lender, locked.value)
  const collected = await withdraw(lender)
  const [lenderEnd, buyerEnd] = [await balances(lenderId), await balances(buyer.publicKey())]

  return {
    ordinary: {
      left,
      paid: afterClaim.cash - before.cash,
      openHash: handedOver.hash,
      closeHash: claim.hash,
    },
    lenora: {
      kept,
      paid: lenderEnd.cash - afterClaim.cash,
      delivered: buyerEnd.shares,
      openHash: locked.hash,
      closeHash: closed.hash,
      paidHash: collected.hash,
    },
  }
}
