// The Lenora loan story, one function per step.
import { addr, call, i128, newWallet, read, submitTransferAnyway, u32, u64 } from './chain.js'
import deployment from '../../deployments/testnet.json' with { type: 'json' }

export const ids = deployment.contracts
export const ONE = 10_000_000n
export const STATUS = ['Open', 'Repaid', 'Defaulted', 'Awaiting delivery']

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
  call(borrower, ids.lenora, 'borrow', addr(borrower.publicKey()), u32(offer), u32(bid), i128(shares), i128(principal))

export const tryToMoveLocked = (borrower, to, amount) =>
  submitTransferAnyway(borrower, ids.fund, to, amount)

export const repay = (borrower, loan) => call(borrower, ids.lenora, 'repay', u32(loan))
export const settle = (anyone, loan) => call(anyone, ids.lenora, 'settle', u32(loan))
export const withdraw = (who) => call(who, ids.lenora, 'withdraw', addr(who.publicKey()))

export const getLoan = (from, id) => read(from, ids.lenora, 'loan', u32(id))

export async function balances(who) {
  const a = addr(who)
  const [shares, locked, cash, credit, approved] = await Promise.all([
    read(who, ids.fund, 'balance', a),
    read(who, ids.fund, 'get_frozen_tokens', a),
    read(who, ids.dollar, 'balance', a),
    read(who, ids.lenora, 'credit', a),
    read(who, ids.rules, 'is_approved', a),
  ])
  return { shares, locked, free: shares - locked, cash, credit, approved }
}
