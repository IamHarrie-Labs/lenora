# How Lenora is built

Lenora is one loan contract, two ways of locking a fund's shares, and a website that talks to them directly. We run no server, so everything the website does can also be done from a terminal or from someone else's code.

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

This picture shows a fund whose token can lock shares. The next section shows what changes for an ordinary Stellar asset.

## Ordinary assets and safes

USTRY, USDY and most other assets on Stellar are older than smart contracts. Their issuer can block a whole balance or take shares back, and nobody can lock part of one. So the loan contract can't leave the pledged shares where they are.

```mermaid
flowchart LR
  H[Borrower's wallet] -- signs once --> N[Loan contract]
  N -- lock, release or deliver --> K[Safes contract]
  K -- opens one for each borrower --> S[Ada's safe]
  K --> T[Ben's safe]
  H -- pledged shares --> S
  S -- repaid --> H
  S -- unpaid --> B[Buyer's wallet]
```

The loan contract asks a fund only a few questions, such as how many shares are locked and whether a buyer may hold them. The `safes` contract answers the same questions for an ordinary asset. To the loan contract it looks like any other fund, so the loan contract runs the same code for both, down to the last byte.

**Each borrower has a safe of their own.** An issuer who takes shares back does so from one address. If everyone's shares shared an address, one borrower's trouble would become everyone's. With separate safes it stays with that borrower and their buyer, and the lender is repaid in any case.

**A safe can do one thing.** It sends the asset it was opened for, when the `safes` contract tells it to, and that contract listens only to its own loan contract. Its code is fixed when it opens. There is no owner here either.

**Each asset has its own pair of contracts.** The loan contract and the safes contract name each other when they are created and can't be changed afterwards. `npm run verify` checks the pair from both sides.

**What a safe can't solve.** The shares do leave the holder's wallet, which is why we prefer the `lien` role where an issuer is willing to add it. An asset whose issuer approves every holder, such as BENJI, would also need that issuer to approve each safe. Anything sent to a safe by hand, outside a loan, stays there, so people should never do that.

## The life of a loan

```mermaid
stateDiagram-v2
  [*] --> Open: borrow
  Open --> Open: repay_part, which unlocks the same part
  Open --> Repaid: repay, before the deadline
  Open --> AwaitingUnlock: repay, while the fund refuses to unlock
  AwaitingUnlock --> Repaid: unlock
  Open --> Defaulted: settle, after the deadline
  Open --> AwaitingDelivery: settle, while the buyer can't receive shares
  AwaitingDelivery --> Defaulted: deliver
```

In both waiting states the money is already settled. Only the movement of shares is delayed, and anyone can finish it once the cause is gone.

## Decisions and the reasons for them

**The shares are never pooled.** A lending pool holds everyone's collateral together, and the issuer has to approve the pool. Where the token allows it, we lock the shares in the wallet the issuer has already approved, and there is nothing new to approve. Where it doesn't, they wait in the borrower's own safe.

**The buyer's cash is locked before the loan opens.** `borrow` fails unless that cash covers the whole debt. The size of the lender's protection is therefore known from the first second, and it can't shrink.

**The lender is repaid first, in every case.** When a loan ends unpaid, `settle` credits the lender with the full debt before it looks at what the shares are worth. If the issuer has taken shares back, the buyer carries that loss.

**Only the clock decides.** A loan is unpaid when its deadline has passed. We read no market price, so nobody can cause a default by moving one.

**People collect their own money.** `repay` and `settle` record what each person is owed, and `withdraw` pays it. If the contract paid them directly, a lender could refuse the payment and force a default.

**A loan can be repaid in parts.** `repay_part` takes any amount below the whole debt, unlocks the same part of the shares and gives the buyer back the cash those shares no longer need. Shares are rounded up in the loan's favour, so the cash that stays locked always covers what is still owed. If the fund won't unlock the shares, the payment is refused and nobody's money moves. Repaying in full still works in that case.

**The fund is allowed to say no.** Unlocking and delivering shares can fail for reasons outside our control, such as a buyer who lost approval. We call the fund in a way that lets the money settle anyway, and record what is still to be done.

**Everyone has their own counter.** An offer, bid or loan is named by its owner and that person's own running number. With one shared counter, two people acting at the same moment would collide and one of them would fail.

**There is no owner.** The loan contract has no administrator, pause or upgrade function. The terms someone signs can't change afterwards.

## What must always be true

| Rule | Test |
|---|---|
| The contract holds exactly the cash it owes | `random_histories_never_lose_or_create_cash` |
| The locked shares are exactly those in unfinished loans | Same test |
| After a part payment, the buyer's cash covers the rest | `what_is_left_is_always_covered` |
| Nothing the issuer does can cost the lender a dollar | `no_issuer_action_can_cost_the_lender_a_dollar` |
| A loan closes even if the fund stops working | `the_lender_is_repaid_even_if_the_fund_stops_working` |
| No share in a safe appears, disappears or reaches the wrong person | `random_histories_never_lose_a_share_or_a_lenders_dollar` |
| The website and the contract agree on the most someone can borrow | `web/test/money.test.js` |

The first three rules are tested by playing random events in random order. The first two use 240 histories in which people borrow, repay in full or in part, miss deadlines and lose approval. The third uses 150 in which the issuer also takes shares back, unlocks them and freezes wallets. The rule about safes uses 120 more, with two borrowers and an issuer who blocks wallets and empties safes.

## Who has to be trusted

| Who | What they could do | What limits it |
|---|---|---|
| Issuer | Take shares back or freeze a wallet | The lender is still repaid. The buyer accepts this risk for the fee |
| Borrower | Disappear | The buyer's cash is already locked |
| Buyer | Lose approval or disappear | Their cash is locked. The shares wait for them |
| Lender | Refuse to be paid | They are credited, so the loan closes anyway |
| Lenora's authors | Nothing | The loan contract has no owner |

[How Lenora protects people](security.md) goes through this in more detail, with a test for each case.

A buyer should know the issuer they are standing behind. If an issuer moved a borrower to a new wallet during a loan, for example, the shares would leave the old wallet and the buyer would have to settle that with the issuer.

## Where things are

| Path | What it holds |
|---|---|
| `contracts/lenora` | The loan contract and its tests |
| `contracts/safes`, `contracts/safe` | A safe for each borrower, for ordinary Stellar assets |
| `contracts/fund-token` | OpenZeppelin's regulated token with the `lien` role |
| `web/src/money.js` | The loan sums, kept the same as the contract's |
| `web/src/terms.js` | Chooses the best offers and buyers, and explains errors |
| `web/src/funds.js` | The funds the app offers, and which contract each loan belongs to |
| `web/src/chain.js` | Builds, tests, signs and sends transactions |
| `web/src/market.js` | Reads every offer, bid and loan from the ledger |
| `web/src/wallets.js`, `web/src/passkey.js` | Wallets and passkey accounts |
| `scripts` | The commands described in the README |
