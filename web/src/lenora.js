// The Lenora loan story, one function per step.
import {
  addAsset,
  addr,
  call,
  i128,
  idOf,
  invokeOp,
  newWallet,
  read,
  submit,
  submitRefused,
  submitTransferAnyway,
  u32,
  u64,
} from './chain.js'
import { mainFund } from './funds.js'
import { ONE } from './money.js'
import { network } from './network.js'

export * from './money.js'

export const ids = network.deployment.contracts
export const STATUS = ['Open', 'Repaid', 'Defaulted', 'Awaiting delivery', 'Awaiting unlock']

/** Three separate wallets. The lender is never approved by the fund's issuer. */
export async function setUpPeople(onStep = () => {}) {
  const [lender, buyer, borrower] = await Promise.all([newWallet(), newWallet(), newWallet()])
  onStep('wallets')
  const g = (k) => addr(k.publicKey())
  await Promise.all([
    call(lender, ids.dollar, 'drip', g(lender), i128(10_000n * ONE)),
    call(buyer, ids.dollar, 'drip', g(buyer), i128(10_000n * ONE)).then(() =>
      call(buyer, ids.faucet, 'approve', g(buyer)),
    ),
    call(borrower, ids.dollar, 'drip', g(borrower), i128(100n * ONE)).then(() =>
      call(borrower, ids.faucet, 'join', g(borrower)),
    ),
  ])
  onStep('funded')
  return { lender, buyer, borrower }
}

/**
 * Every fund has a Lenora contract of its own, and each one counts from 1. So an
 * id also says which contract it is `at`, and whatever is done with it goes there.
 */
const open = async (at, who, fn, ...args) => {
  const done = await call(who, at, fn, addr(who.publicKey()), ...args)
  return { ...done, value: { ...done.value, at } }
}
const on = (who, id, fn) => call(who, id.at, fn, idOf(id))

export const postOffer = (lender, { cash, interestBps, term, fund = mainFund }) =>
  open(fund.lenora, lender, 'post_offer', i128(cash), u32(interestBps), u64(term))

export const postBid = (buyer, { cash, price, feeBps, fund = mainFund }) =>
  open(fund.lenora, buyer, 'post_bid', i128(cash), i128(price), u32(feeBps))

export async function borrow(borrower, { offer, bid, shares, principal }) {
  if (offer.at !== bid.at) throw new Error('This offer and this buyer are for different funds.')
  return open(offer.at, borrower, 'borrow', idOf(offer), idOf(bid), i128(shares), i128(principal))
}

export const tryToMoveLocked = (borrower, to, amount) => submitTransferAnyway(borrower, ids.fund, to, amount)

export const repay = (borrower, loan) => on(borrower, loan, 'repay')
export const repayPart = (borrower, loan, amount) =>
  call(borrower, loan.at, 'repay_part', idOf(loan), i128(amount))

/**
 * If the buyer can't receive the shares, the token rolls the delivery back and
 * the loan still closes. The network charges for the records that attempt
 * touched, but the dry run leaves them out, so ask for more room than it says.
 */
export const settle = (anyone, loan) =>
  submit(anyone, invokeOp(loan.at, 'settle', [idOf(loan)]), { spareWriteBytes: 1_000 })

const TOO_EARLY = 13
/** Close an overdue loan. The ledger's clock runs a few seconds behind ours, so give it time to catch up. */
export async function settleWhenDue(anyone, loan) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await settle(anyone, loan)
    } catch (e) {
      if (e.code !== TOO_EARLY || attempt === 10) throw e
      await new Promise((r) => setTimeout(r, 2_000))
    }
  }
}

export const deliver = (anyone, loan) => on(anyone, loan, 'deliver')
export const unlock = (anyone, loan) => on(anyone, loan, 'unlock')
export const cancelOffer = (lender, offer) => on(lender, offer, 'cancel_offer')
export const cancelBid = (buyer, bid) => on(buyer, bid, 'cancel_bid')
export const withdraw = (who, fund = mainFund) => call(who, fund.lenora, 'withdraw', addr(who.publicKey()))

/**
 * Testnet only: open this account if it needs opening, approve it with the test fund and hand it
 * 1,000 shares and $1,000. Throwaway helpers send everything at once, so the
 * person setting up has nothing to sign.
 */
export async function getTestFunds(who, { open } = {}) {
  const me = addr(who)
  const [joined] = await Promise.all([
    newWallet().then((helper) => call(helper, ids.faucet, 'join', me)),
    newWallet().then((helper) => call(helper, ids.dollar, 'drip', me, i128(1_000n * ONE))),
    open?.(),
  ])
  return joined
}
export const getTestDollars = (key, amount) =>
  call(key, ids.dollar, 'drip', addr(key.publicKey()), i128(amount))

/**
 * Testnet only: 1,000 shares of a test copy. An ordinary wallet signs once to say
 * it may hold the asset, if it doesn't already, and a helper sends the rest.
 */
export async function getTestShares(key, fund, { add }) {
  const [helper] = await Promise.all([newWallet(), add && addAsset(key, fund)])
  return call(helper, fund.desk, 'give', addr(key.publicKey()))
}
/** The stand-in issuer takes back shares from the safe of someone who asked for it. */
export const losePledged = (who, fund, amount) =>
  call(who, fund.desk, 'take_back', addr(who.publicKey()), i128(amount))

/** The test fund's issuer takes back shares from a wallet that asked for it. */
export const loseShares = (who, amount) =>
  call(who, ids.faucet, 'remove_shares', addr(who.publicKey()), i128(amount))

/** The buyer drops their own approval, or gets it back, from the demo faucet. */
export const loseApproval = (who) => call(who, ids.faucet, 'leave', addr(who.publicKey()))
export const regainApproval = (who) => call(who, ids.faucet, 'approve', addr(who.publicKey()))

// ---- The ordinary loan, for comparison ----

/** What the fund answers when shares are sent to someone the issuer hasn't approved. */
export const NOT_APPROVED = 304

export const ordinaryLend = (lender, { shares, principal, due, term }) =>
  call(
    lender,
    ids.ordinary,
    'lend',
    addr(lender.publicKey()),
    i128(shares),
    i128(principal),
    i128(due),
    u64(term),
  )

export const ordinaryBorrow = (borrower, loan) =>
  call(borrower, ids.ordinary, 'borrow', addr(borrower.publicKey()), idOf(loan))

/** Try to send the shares to the lender. The fund refuses, because they aren't approved. */
export const ordinaryClaim = (lender, borrower, loan) =>
  submitRefused(lender, invokeOp(ids.ordinary, 'claim', [idOf(loan)]), {
    who: lender.publicKey(),
    like: { who: borrower.publicKey(), op: invokeOp(ids.ordinary, 'repay', [idOf(loan)]) },
  })

export const getLoan = (id) => read(id.at, 'loan', idOf(id))

const NO_TRUSTLINE = 13
/** A Stellar asset refuses to answer for an ordinary wallet that hasn't added it. */
const balanceOf = (token, who) =>
  read(token, 'balance', who).catch((e) => {
    if (e.code === NO_TRUSTLINE) return null
    throw e
  })

/** How much of a fund someone has, wherever it is kept, and how much of it is locked. */
export async function holding(who, fund) {
  const a = addr(who)
  if (!fund.safes) {
    const [shares, locked, approved] = await Promise.all([
      read(fund.token, 'balance', a),
      read(fund.token, 'get_frozen_tokens', a),
      ids.rules ? read(ids.rules, 'is_approved', a) : true,
    ])
    return { shares, locked, free: shares - locked, approved, needsAsset: false }
  }
  const [free, locked, safe] = await Promise.all([
    balanceOf(fund.token, a),
    read(fund.safes, 'get_frozen_tokens', a),
    read(fund.safes, 'safe_of', a),
  ])
  const needsAsset = free === null
  const approved = !needsAsset && (await read(fund.token, 'authorized', a))
  return { shares: (free ?? 0n) + locked, locked, free: free ?? 0n, approved, needsAsset, safe }
}

export async function dollars(who) {
  const cash = await balanceOf(ids.dollar, addr(who))
  return { cash: cash ?? 0n, needsDollar: cash === null }
}
export const creditOf = (who, fund) => read(fund.lenora, 'credit', addr(who))

export async function balances(who, fund = mainFund) {
  const [held, cash, credit] = await Promise.all([holding(who, fund), dollars(who), creditOf(who, fund)])
  return { ...held, ...cash, credit }
}
