# For judges

**Lenora in one line:** borrow against a tokenized fund that stays in your own wallet, backed by a buyer who has already locked the cash.

**[Watch the demo video](https://youtu.be/Ju6b9g14mak)**. It takes under two minutes and shows a real loan on testnet from start to finish.

## Check it in about four minutes

```sh
npm install
npm run demo
```

Node 22 or newer is all you need. The command opens three new loans on Stellar testnet, plus one with an ordinary lender to compare, checks every balance and prints a link for every transaction. To use the app, open [uselenora.vercel.app/app](https://uselenora.vercel.app/app) and choose the demo wallet. The side-by-side comparison is on the [proof page](https://uselenora.vercel.app/proof).

### Or in the browser, in about two minutes

There is nothing to install or sign up for.

1. Open [uselenora.vercel.app/app](https://uselenora.vercel.app/app) and choose the demo wallet. It fills itself with 1,000 test shares and 1,000 test dollars in about ten seconds.
2. **Portfolio:** press the borrow button. The dollars arrive and the shares lock in the same wallet. Then repay, and they unlock.
3. **Lend:** post an offer, then press **Try a borrower** and **Repay as the borrower**, and collect your money with its interest.
4. **Buy:** lock cash, then press **Try a borrower**. That loan lasts five minutes. Let it lapse, close it, and the shares are yours at your price.

The borrower in steps 3 and 4 is a stand-in wallet that your own browser runs ([`stand-in.js`](web/src/stand-in.js)). Its loans are real testnet transactions, and **Activity** links to each one.

## Claims and proof

These transactions come from one run of `npm run demo` on 25 December 2026. Your run will produce its own.

| Claim | Transaction | Test |
|---|---|---|
| One signature locks the shares and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/58715bf7533e5123547f54f5aabb6235e967e7262eb2c3488adc38c5bb973513) | `borrowing_locks_shares_in_the_borrowers_own_wallet` |
| Locked shares can't be moved (this transaction **failed**, as it should) | [View](https://stellar.expert/explorer/testnet/tx/0adbdcbc18dbe5dd7595fc66ee483a651619627ee8cafa1b96f3220c5b1ae4f9) | `locked_shares_cannot_move_but_free_ones_can` |
| Repaying unlocks everything | [View](https://stellar.expert/explorer/testnet/tx/c107933af07937dacd83ef1ae74da5a8f1720ea057c1fc3f2c99e5f41f87f839) | `repaying_unlocks_everything_and_pays_everyone` |
| After the deadline, the approved buyer gets the shares | [View](https://stellar.expert/explorer/testnet/tx/e9fcffcf39fd8c72904ebdcfd43d7bb1dc8e7ff764b60ced5b48a05b3e60c293) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| The lender is paid in full without ever being approved by the issuer | [View](https://stellar.expert/explorer/testnet/tx/51b12e789e9f3730c0a3282e04f9c3306da9439da1a35b62b8b6114196b29a91) | Same test |
| With an ordinary loan, the same lender gets nothing (this transaction **failed**: the fund refused it with error 304, not approved) | [View](https://stellar.expert/explorer/testnet/tx/5f0c740ae7f1561fe5a27aa80927a2a564cccd02e95f19d31c725b4a73967403) | `an_unapproved_lender_cannot_collect_a_missed_loan` |
| Shares that weren't pledged stay free | [View](https://stellar.expert/explorer/testnet/tx/785346d32d29a28538a6a9abb5045b674e4e5cc882177b1adbcabeaedc817cd0) | `default_leaves_unpledged_shares_free` |
| Lenora can't touch shares nobody pledged | | `it_cannot_take_shares_nobody_pledged` |
| Lenora's role can't mint, burn or freeze a wallet | | `it_has_no_issuer_powers` |
| A buyer losing approval doesn't hurt the lender | [Loan closes](https://stellar.expert/explorer/testnet/tx/56efcbb235b7a85ab27e1bc98f7828d9077999f0dd0724de6b5f9ea7979c8bbb), [shares delivered later](https://stellar.expert/explorer/testnet/tx/1d99da3a209b5f9eff205aa4ae19c33234ef976d826c66665f6d73595feeb938) | `buyer_losing_approval_does_not_hurt_the_lender` |
| The issuer withdrawing Lenora's permission doesn't block a repayment | | `losing_the_issuers_permission_does_not_block_repayment` |
| Cash always adds up | | `random_histories_never_lose_or_create_cash` |

Contract addresses are in [`deployments/testnet.json`](deployments/testnet.json).

## Closest projects in this hackathon

- **Overdose** moves fund shares into a Blend lending pool and makes liquidation work there. Lenora never moves the shares unless the loan defaults, and needs no price feed.
- **Pawn Ticket** also lends against a fund token until a fixed date, with no price feed and repayments a lender can't block. It takes the token into its contract and gives it to the lender on default, so for a restricted fund the issuer must approve both. With Lenora the shares stay in the owner's wallet and the lender needs no approval, because an approved buyer has already locked the cash.
- **Arrha** reserves dollars in the payer's wallet for a payment. Lenora locks fund shares in the owner's wallet for a loan.

## What is not proven

- No fund issuer has agreed to grant the `lien` role.
- Nobody outside this project has used it.
- The contracts have not been audited.
- The fund, the dollar and the approval list are our own test versions.

The full list is under [Limits](README.md#limits).
