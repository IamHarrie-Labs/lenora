// Testnet only: a stand-in borrower, so one visitor can see a loan from the
// lender's or the buyer's side without waiting for somebody else.
import { Keypair } from '@stellar/stellar-sdk'
import { walletFrom } from './chain.js'
import { borrow, getTestFunds, ONE, repay } from './lenora.js'
import { idKey } from './market.js'
import { isTest } from './network.js'
import { mostFor } from './terms.js'

const KEYS = 'lenora-stand-ins'
const saved = () => { try { return JSON.parse(localStorage.getItem(KEYS)) ?? {} } catch { return {} } }

/** Can this browser act for the borrower of this loan? */
export const plays = (loan) => isTest && Boolean(saved()[loan.borrower])

/** Open a loan of up to 1,000 shares on exactly this offer and this bid. */
export async function borrowAsStandIn(offer, bid) {
  if (!isTest) throw new Error('Stand-in borrowers only exist on testnet.')
  const affordable = (bid.cash * ONE) / bid.price
  const shares = affordable < 1_000n * ONE ? affordable : 1_000n * ONE
  const principal = mostFor(shares, offer, bid)
  const key = Keypair.random()
  await getTestFunds(key.publicKey(), { isNew: true })
  const opened = await borrow(key, { offer: offer.id, bid: bid.id, shares, principal })
  localStorage.setItem(KEYS, JSON.stringify({ ...saved(), [key.publicKey()]: key.secret() }))
  return opened
}

export function repayAsStandIn(loan) {
  const secret = saved()[loan.borrower]
  if (!secret) throw new Error(`This browser didn’t open loan ${idKey(loan.id)}.`)
  return repay(walletFrom(secret), loan.id)
}
