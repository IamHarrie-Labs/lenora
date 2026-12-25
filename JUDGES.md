# For judges

**Lenora in one line:** borrow against a tokenized fund that stays in your own wallet, backed by a buyer who has already locked the cash.

## Check it in about four minutes

```sh
npm install
npm run demo
```

Node 22 or newer is all you need. The command opens three new loans on Stellar testnet, checks every balance and prints a link for every transaction. For the click-through version, run `npm run dev` and open http://localhost:5199.

## Claims and proof

These transactions come from one run of `npm run demo` on 25 December 2026. Your run will produce its own.

| Claim | Transaction | Test |
|---|---|---|
| One signature locks the shares and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/e4b694e1d968b6f6c4d415a7abe766c2f443ac70b7d95cb9b9dcd83f6e682dc4) | `borrowing_locks_shares_in_the_borrowers_own_wallet` |
| Locked shares can't be moved (this transaction **failed**, as it should) | [View](https://stellar.expert/explorer/testnet/tx/f630924b0c6b0e82b4615a0b81df070feafcc2ac2519b4780d7f91ce72c09fa5) | `locked_shares_cannot_move_but_free_ones_can` |
| Repaying unlocks everything | [View](https://stellar.expert/explorer/testnet/tx/52a997ce1f7c9a8c6b0deca33721ff175408c0a1eb4c88e130433430c8e7f5a3) | `repaying_unlocks_everything_and_pays_everyone` |
| After the deadline, the approved buyer gets the shares | [View](https://stellar.expert/explorer/testnet/tx/93fb82f35553d6e33c847c93eec27bdadfad673fd1066ed35364ef039a40ad43) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| The lender is paid in full without ever being approved by the issuer | [View](https://stellar.expert/explorer/testnet/tx/a9f363688583d93801eb9b8a62826527731e46aa3a75a94392ef968267ba2d1f) | Same test |
| Shares that weren't pledged stay free | [View](https://stellar.expert/explorer/testnet/tx/354863be93311038c52a1f96f5c4948b1036190c3c19dd0e60c6ae541f2788d7) | `default_leaves_unpledged_shares_free` |
| Lenora can't touch shares nobody pledged | | `it_cannot_take_shares_nobody_pledged` |
| Lenora's role can't mint, burn or freeze a wallet | | `it_has_no_issuer_powers` |
| A buyer losing approval doesn't hurt the lender | [Loan closes](https://stellar.expert/explorer/testnet/tx/c1224bdfe8b9cf8030fc865ec725793baece32678ac3cf3c46f461ec2443fc07), [shares delivered later](https://stellar.expert/explorer/testnet/tx/a3355520ae2e07be9a1990ff45d900257346fbc77f069a31cd4a91ea11cbe20a) | `buyer_losing_approval_does_not_hurt_the_lender` |
| The issuer withdrawing Lenora's permission doesn't block a repayment | | `losing_the_issuers_permission_does_not_block_repayment` |
| Cash always adds up | | `random_histories_never_lose_or_create_cash` |

Contract addresses are in [`deployments/testnet.json`](deployments/testnet.json).

## Closest projects in this hackathon

- **Overdose** moves fund shares into a Blend lending pool and makes liquidation work there. Lenora never moves the shares unless the loan defaults, and needs no price feed.
- **Arrha** reserves dollars in the payer's wallet for a payment. Lenora locks fund shares in the owner's wallet for a loan.

## What is not proven

- No fund issuer has agreed to grant the `lien` role.
- Nobody outside this project has used it.
- The contracts have not been audited.
- The fund, the dollar and the approval list are our own test versions.

The full list is under [Limits](README.md#limits).
