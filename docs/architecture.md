# How Lenora is built

Lenora is one loan contract, one small addition to a fund's token, and a website that talks to both directly. We run no server, so everything the website does can also be done from a terminal or from someone else's code.

```mermaid
flowchart LR
  L[Lender] -- locks dollars --> N
  B[Approved buyer] -- locks dollars --> N
  H[Borrower's own wallet] -- signs once --> N
  N[Loan contract] -- pays out dollars --> H
  N -- locks, unlocks or delivers<br/>only what was pledged --> F[Fund token]
  F -- asks who may hold shares --> R[Issuer's rules]
  F -. the shares stay here .- H
```

## The life of a loan

```mermaid
stateDiagram-v2
  [*] --> Open: borrow
  Open --> Repaid: repay, before the deadline
  Open --> AwaitingUnlock: repay, while the fund refuses to unlock
  AwaitingUnlock --> Repaid: unlock
  Open --> Defaulted: settle, after the deadline
  Open --> AwaitingDelivery: settle, while the buyer can't receive shares
  AwaitingDelivery --> Defaulted: deliver
```

In both waiting states the money is already settled. Only the movement of shares is delayed, and anyone can finish it once the cause is gone.

## Decisions and the reasons for them

**The shares never enter our contract.** A lending pool holds the collateral, so the issuer has to approve the pool. We lock the shares in the wallet the issuer has already approved, and there is nothing new for the issuer to approve as a holder.

**The buyer's cash is locked before the loan opens.** `borrow` fails unless that cash covers the whole debt. The size of the lender's protection is therefore known from the first second, and it can't shrink.

**The lender is repaid first, in every case.** When a loan ends unpaid, `settle` credits the lender with the full debt before it looks at what the shares are worth. If the issuer has taken shares back, the buyer carries that loss.

**Only the clock decides.** A loan is unpaid when its deadline has passed. We read no market price, so nobody can cause a default by moving one.

**People collect their own money.** `repay` and `settle` record what each person is owed, and `withdraw` pays it. If the contract paid them directly, a lender could refuse the payment and force a default.

**The fund is allowed to say no.** Unlocking and delivering shares can fail for reasons outside our control, such as a buyer who lost approval. We call the fund in a way that lets the money settle anyway, and record what is still to be done.

**Everyone has their own counter.** An offer, bid or loan is named by its owner and that person's own running number. With one shared counter, two people acting at the same moment would collide and one of them would fail.

**There is no owner.** The loan contract has no administrator, pause or upgrade function. The terms someone signs can't change afterwards.

## What must always be true

| Rule | Test |
|---|---|
| The contract holds exactly the cash it owes | `random_histories_never_lose_or_create_cash` |
| The locked shares are exactly those in unfinished loans | Same test |
| Nothing the issuer does can cost the lender a dollar | `no_issuer_action_can_cost_the_lender_a_dollar` |
| A loan closes even if the fund stops working | `the_lender_is_repaid_even_if_the_fund_stops_working` |
| The website and the contract agree on the most someone can borrow | `web/test/money.test.js` |

The first three rules are tested by playing random events in random order. The first two use 200 histories in which people borrow, repay, miss deadlines and lose approval. The third uses 150 in which the issuer also takes shares back, unlocks them and freezes wallets.

## Who has to be trusted

| Who | What they could do | What limits it |
|---|---|---|
| Issuer | Take shares back or freeze a wallet | The lender is still repaid. The buyer accepts this risk for the fee |
| Borrower | Disappear | The buyer's cash is already locked |
| Buyer | Lose approval or disappear | Their cash is locked. The shares wait for them |
| Lender | Refuse to be paid | They are credited, so the loan closes anyway |
| Lenora's authors | Nothing | The loan contract has no owner |

A buyer should know the issuer they are standing behind. If an issuer moved a borrower to a new wallet during a loan, for example, the shares would leave the old wallet and the buyer would have to settle that with the issuer.

## Where things are

| Path | What it holds |
|---|---|
| `contracts/lenora` | The loan contract and its tests |
| `contracts/fund-token` | OpenZeppelin's regulated token with the `lien` role |
| `web/src/money.js` | The loan sums, kept the same as the contract's |
| `web/src/terms.js` | Chooses the best offers and buyers, and explains errors |
| `web/src/chain.js` | Builds, tests, signs and sends transactions |
| `web/src/market.js` | Reads every offer, bid and loan from the ledger |
| `web/src/wallets.js`, `web/src/passkey.js` | Wallets and passkey accounts |
| `scripts` | The commands described in the README |
