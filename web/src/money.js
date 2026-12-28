// The loan sums. These must match contracts/lenora to the last unit; web/test checks that they do.

/** Shares, dollars and prices all have 7 decimals. */
export const ONE = 10_000_000n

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
