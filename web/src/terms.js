// Picks the best live terms and turns contract errors into plain words.
import { quote } from './money.js'

const BPS = 10_000n

/** The most a borrower can take against `shares` on these terms. */
export function mostFor(shares, offer, bid) {
  if (!offer || !bid || !shares || shares <= 0n) return 0n
  const cover = (shares * bid.price) / 10_000_000n
  let most = (cover * BPS) / (BPS + BigInt(offer.interest_bps))
  while (
    most > 0n &&
    !quote({
      shares,
      principal: most,
      interestBps: offer.interest_bps,
      price: bid.price,
      feeBps: bid.fee_bps,
    }).covered
  )
    most -= 1n
  return most < offer.cash ? most : offer.cash
}

/** The loan length to suggest first: the shortest that lasts at least a day. */
export const usual = (offers) => offers.find((o) => o.term_secs >= 86_400n) ?? offers[0]

/** The most someone can borrow with these free shares, given the cash this lender and buyer have. */
export function reach(free, offer, bid) {
  if (!offer || !bid || bid.price <= 0n) return 0n
  const covered = (bid.cash * 10_000_000n) / bid.price
  return mostFor(free < covered ? free : covered, offer, bid)
}

export const priceUp = (shares, principal, offer, bid) =>
  quote({ shares, principal, interestBps: offer.interest_bps, price: bid.price, feeBps: bid.fee_bps })

/** One offer per loan length: the cheapest that still has cash. */
export function lengths(offers, me) {
  const best = new Map()
  for (const o of offers) {
    if (o.cash <= 0n || o.lender === me) continue
    const has = best.get(o.term_secs)
    if (
      !has ||
      o.interest_bps < has.interest_bps ||
      (o.interest_bps === has.interest_bps && o.cash > has.cash)
    )
      best.set(o.term_secs, o)
  }
  return [...best.values()].sort((a, b) => Number(a.term_secs - b.term_secs))
}

/** One buyer per price: the lowest fee, highest price first. */
export function buyers(bids, me) {
  const best = new Map()
  for (const b of bids) {
    if (b.cash <= 0n || b.buyer === me) continue
    const has = best.get(b.price)
    if (!has || b.fee_bps < has.fee_bps || (b.fee_bps === has.fee_bps && b.cash > has.cash))
      best.set(b.price, b)
  }
  return [...best.values()].sort((a, b) => Number(b.price - a.price)).slice(0, 3)
}

export const REASONS = {
  5: 'Someone borrowed from this offer first. Choose a smaller amount.',
  6: 'This buyer has less cash free now. Lock fewer shares or pick another buyer.',
  7: 'The buyer’s price doesn’t cover this much. Borrow less.',
  8: 'You can’t borrow against your own bid.',
  9: 'The fund’s issuer has frozen this wallet.',
  10: 'Shares you pledged earlier are no longer locked, so new loans are paused.',
  11: 'This loan is already closed.',
  12: 'The deadline has passed. This loan can no longer be repaid.',
  13: 'The deadline hasn’t passed yet.',
  14: 'These shares were already delivered.',
  15: 'There is nothing to collect.',
  17: 'The fund still won’t unlock these shares. Try again later.',
  18: 'That pays the whole loan. Repay it in full instead.',
  41: 'This buyer can’t receive this fund’s shares right now. Pick another buyer.',
  42: 'This wallet doesn’t hold that many free shares.',
  304: 'The buyer isn’t approved by the fund’s issuer any more. Pick another buyer.',
}

export function explain(error) {
  if (REASONS[error?.code]) return REASONS[error.code]
  const text = String(error?.message ?? error)
  if (error?.name === 'NotAllowedError' || /timed out or was not allowed/i.test(text))
    return 'The passkey wasn’t confirmed. Nothing was sent.'
  if (/declin|reject|denied|cancel|closed/i.test(text) && !/network rejected/i.test(text))
    return 'You cancelled in your wallet. Nothing was sent.'
  if (/insufficient|balance is not sufficient|Error\(Contract, #100\)/i.test(text))
    return 'This wallet doesn’t hold enough for that.'
  if (/queue full|retry later|too many requests/i.test(text))
    return 'Stellar is busy right now. Nothing was sent. Try again in a moment.'
  if (/fetch|network ?error|timeout/i.test(text))
    return 'Stellar didn’t answer. Check your connection and try again.'
  return text.length < 160 ? text : 'The network refused this transaction. Nothing changed.'
}
