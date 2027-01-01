# How Lenora protects people

This page is for a reviewer, an issuer or a developer who wants to know what could go wrong and what stops it. Every protection here is in the contract code, and each one names the test that checks it. We are working towards an independent audit, which comes before mainnet, and this page is where we would ask an auditor to begin.

## What we protect

Three things matter most, in this order.

1. The lender gets back the full debt once a loan has opened.
2. Nobody can reach shares that their holder didn't pledge.
3. The contract always holds exactly the cash it owes.

## What someone might try

| Someone tries to | What stops them | Test |
|---|---|---|
| Open a loan the buyer's cash doesn't cover | `borrow` refuses it, and nothing moves | `a_loan_must_be_fully_covered` |
| Move shares while they are locked | The fund's token refuses the transfer | `locked_shares_cannot_move_but_free_ones_can` |
| Pledge the same shares twice | The second lock fails, and so does the loan | `shares_cannot_be_pledged_twice` |
| Borrow, repay, cancel or withdraw in someone else's name | Each of these needs that person's signature | `nobody_can_act_for_someone_else` |
| Lock more shares than the holder signed for | The token asks for a signature on the exact amount | `the_token_also_wants_the_borrowers_signature_for_the_lock` |
| Take shares nobody pledged, through a fault in the loan contract | The token keeps its own record of what was pledged | `it_cannot_take_shares_nobody_pledged` |
| Use Lenora's role to create, destroy or freeze shares | The `lien` role has none of these powers | `it_has_no_issuer_powers` |
| Take shares straight out of a safe | A safe listens only to the contract that opened it | `nobody_can_take_shares_out_of_a_safe_directly` |
| Close the same loan twice and be paid twice | A closed loan can't be closed again | `a_loan_closes_only_once` |
| Close a loan early, or repay it late | The deadline is checked to the second | `deadline_is_exact` |
| Use a part payment to weaken the cash behind the rest | Shares are rounded in the loan's favour | `what_is_left_is_always_covered` |
| Use one loan to unlock the shares of another | Locked shares are counted across all of a person's loans | `one_loan_ending_never_unlocks_another` |
| Refuse a payment in order to force a default | People are credited, and collect their cash themselves | `repaying_unlocks_everything_and_pays_everyone` |
| Move a market price to end a loan | Lenora reads no price | There is no such call in the code |

## What an issuer can do

An issuer keeps every power it has, so we test what happens when it uses them during a loan.

| The issuer | What happens to the lender | Test |
|---|---|---|
| Takes back every pledged share | Is repaid in full | `the_lender_is_repaid_even_if_the_issuer_removes_shares` |
| Moves the holder to another wallet | Is repaid in full | `the_lender_is_repaid_even_if_the_issuer_moves_the_holder` |
| Pauses the fund | The loan still closes, and the buyer receives the shares | `a_paused_fund_still_settles` |
| Breaks the fund's own rules | Is repaid in full | `the_lender_is_repaid_even_if_the_fund_stops_working` |
| Stops approving the buyer | Is repaid in full, and the shares wait for the buyer | `buyer_losing_approval_does_not_hurt_the_lender` |
| Withdraws Lenora's permission | The borrower can still repay them | `losing_the_issuers_permission_does_not_block_repayment` |
| Empties one borrower's safe | Is repaid in full, and no other safe is touched | `taking_shares_from_one_borrower_never_touches_another` |

When shares are gone, the buyer carries the loss. It can never be more than the debt, and the buyer's fee is the payment for accepting it.

## Testing what we didn't think of

A test written by hand covers only the cases its author imagined. So three more tests play random events in random order, and check the sums as they go.

| Random histories | What happens in them | What must stay true |
|---|---|---|
| 240 | People borrow, repay in full or in part, miss deadlines and lose approval | The contract holds exactly the cash it owes, and the locked shares are exactly those in unfinished loans |
| 150 | The issuer also takes shares back, unlocks them and freezes wallets | Every loan can be closed, and the lender gets back every dollar |
| 120 | Two people use safes while the issuer blocks wallets and empties safes | No share appears, disappears or reaches the wrong person |

The numbers are repeatable, so a failure can be run again exactly. All of this runs on every change, together with the other contract tests.

```sh
cargo test --workspace
cargo test -p lenora random_histories
cargo test -p lenora no_issuer_action
```

## What Lenora relies on

- **The issuer and the buyer's judgement.** A buyer promises to pay a fixed price, so they should know the issuer they are standing behind.
- **The dollar.** Cash waits in the loan contract. If the company behind the dollar blocked that contract, the cash would wait until it was unblocked.
- **Stellar's clock.** A deadline is compared with the time the network agrees on for each ledger.
- **OpenZeppelin's regulated token 0.8.0.** Our fund token adds the `lien` role to it, and leaves the issuer's own powers as they were.
- **Nobody at Lenora.** The loan contract has no owner, pause or upgrade function, so we can't change the terms someone has signed. It also means that a fault would be corrected by publishing a new contract, and open loans would finish on the old one.

Records stay active for about 60 days after they were last written, and the longest loan is 30 days. Cash that someone leaves uncollected for longer isn't lost. Stellar archives the record, and it can be restored.

## Telling us about a problem

If you find a fault, please open an issue on GitHub that asks for a private contact, and leave the details out until we reply.
