// The Lenora loan story, one function per step.
import {
  addr, call, fund, i128, idOf, invokeOp, newWallet, read, submit, submitRefused,
  submitTransferAnyway, u32, u64,
} from './chain.js'
import { network } from './network.js'

export const ids = network.deployment.contracts
export const ONE = 10_000_000n
export const STATUS = ['Open', 'Repaid', 'Defaulted', 'Awaiting delivery', 'Awaiting unlock']

/** Whole units with up to `dp` decimals, for display. */
export function show(amount, dp = 2) {
  const n = Number(amount) / Number(ONE)
  return n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })
}

const bpsUp = (amount, bps) => (amount * BigInt(bps) + 9_999n) / 10_000n

/** The same sums as the contract, so a borrower sees the cost before signing. */
export function quote({ shares, principal, interestBps, price, feeBps }) {
  const cover = (shares * price) / ONE
  const due = principal + bpsUp(principal, interestBps)
  const fee = bpsUp(cover, feeBps)
  return { cover, due, fee, received: principal - fee, surplus: cover - due, covered: cover >= due }
}

/** Three separate wallets. The lender is never approved by the fund's issuer. */
export async function setUpPeople(onStep = () => {}) {
  const [lender, buyer, borrower] = await Promise.all([newWallet(), newWallet(), newWallet()])
  onStep('wallets')
  const g = (k) => addr(k.publicKey())
  await Promise.all([
    call(lender, ids.dollar, 'drip', g(lender), i128(10_000n * ONE)),
    call(buyer, ids.dollar, 'drip', g(buyer), i128(10_000n * ONE))
      .then(() => call(buyer, ids.faucet, 'approve', g(buyer))),
    call(borrower, ids.dollar, 'drip', g(borrower), i128(100n * ONE))
      .then(() => call(borrower, ids.faucet, 'join', g(borrower))),
  ])
  onStep('funded')
  return { lender, buyer, borrower }
}

export const postOffer = (lender, { cash, interestBps, term }) =>
  call(lender, ids.lenora, 'post_offer', addr(lender.publicKey()), i128(cash), u32(interestBps), u64(term))

export const postBid = (buyer, { cash, price, feeBps }) =>
  call(buyer, ids.lenora, 'post_bid', addr(buyer.publicKey()), i128(cash), i128(price), u32(feeBps))

export const borrow = (borrower, { offer, bid, shares, principal }) =>
  call(borrower, ids.lenora, 'borrow', addr(borrower.publicKey()), idOf(offer), idOf(bid), i128(shares), i128(principal))

export const tryToMoveLocked = (borrower, to, amount) =>
  submitTransferAnyway(borrower, ids.fund, to, amount)

export const repay = (borrower, loan) => call(borrower, ids.lenora, 'repay', idOf(loan))

/**
 * If the buyer can't receive the shares, the token rolls the delivery back and
 * the loan still closes. The network charges for the records that attempt
 * touched, but the dry run leaves them out, so ask for more room than it says.
 */
export const settle = (anyone, loan) =>
  submit(anyone, invokeOp(ids.lenora, 'settle', [idOf(loan)]), { spareWriteBytes: 1_000 })

const TOO_EARLY = 13
/** Close an overdue loan. The ledger's clock runs a few seconds behind ours, so give it time to catch up. */
export async function settleWhenDue(anyone, loan) {
  for (let attempt = 1; ; attempt++) {
    try { return await settle(anyone, loan) } catch (e) {
      if (e.code !== TOO_EARLY || attempt === 10) throw e
      await new Promise((r) => setTimeout(r, 2_000))
    }
  }
}

export const deliver = (anyone, loan) => call(anyone, ids.lenora, 'deliver', idOf(loan))
export const unlock = (anyone, loan) => call(anyone, ids.lenora, 'unlock', idOf(loan))
export const cancelOffer = (lender, offer) => call(lender, ids.lenora, 'cancel_offer', idOf(offer))
export const cancelBid = (buyer, bid) => call(buyer, ids.lenora, 'cancel_bid', idOf(bid))
export const withdraw = (who) => call(who, ids.lenora, 'withdraw', addr(who.publicKey()))

/**
 * Testnet only: open this account, approve it with the test fund and hand it
 * 1,000 shares and $1,000. Throwaway helpers send everything at once, so the
 * person setting up has nothing to sign.
 */
export async function getTestFunds(who, { isNew }) {
  const me = addr(who)
  const [joined] = await Promise.all([
    newWallet().then((helper) => call(helper, ids.faucet, 'join', me)),
    newWallet().then((helper) => call(helper, ids.dollar, 'drip', me, i128(1_000n * ONE))),
    isNew && fund(who),
  ])
  return joined
}
export const getTestDollars = (key, amount) => call(key, ids.dollar, 'drip', addr(key.publicKey()), i128(amount))

/** The buyer drops their own approval, or gets it back, from the demo faucet. */
export const loseApproval = (who) => call(who, ids.faucet, 'leave', addr(who.publicKey()))
export const regainApproval = (who) => call(who, ids.faucet, 'approve', addr(who.publicKey()))

// ---- The ordinary loan, for comparison ----

/** What the fund answers when shares are sent to someone the issuer hasn't approved. */
export const NOT_APPROVED = 304

export const ordinaryLend = (lender, { shares, principal, due, term }) =>
  call(lender, ids.ordinary, 'lend', addr(lender.publicKey()), i128(shares), i128(principal), i128(due), u64(term))

export const ordinaryBorrow = (borrower, loan) =>
  call(borrower, ids.ordinary, 'borrow', addr(borrower.publicKey()), idOf(loan))

/** Try to send the shares to the lender. The fund refuses, because they aren't approved. */
export const ordinaryClaim = (lender, borrower, loan) =>
  submitRefused(lender, invokeOp(ids.ordinary, 'claim', [idOf(loan)]), {
    who: lender.publicKey(),
    like: { who: borrower.publicKey(), op: invokeOp(ids.ordinary, 'repay', [idOf(loan)]) },
  })

export const getLoan = (from, id) => read(from, ids.lenora, 'loan', idOf(id))

export async function balances(who) {
  const a = addr(who)
  const [shares, locked, cash, credit, approved] = await Promise.all([
    read(who, ids.fund, 'balance', a),
    read(who, ids.fund, 'get_frozen_tokens', a),
    // Real USDC refuses to answer for a wallet that hasn't added it yet.
    read(who, ids.dollar, 'balance', a).catch((e) => { if (e.code === 13) return null; throw e }),
    read(who, ids.lenora, 'credit', a),
    ids.rules ? read(who, ids.rules, 'is_approved', a) : true,
  ])
  return { shares, locked, free: shares - locked, cash: cash ?? 0n, needsDollar: cash === null, credit, approved }
}
