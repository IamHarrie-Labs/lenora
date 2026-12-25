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
| One signature locks the shares and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/cedb78c20eaaf380dac1045ad28f287702badc5150a630792f9a5120c70f30e3) | `borrowing_locks_shares_in_the_borrowers_own_wallet` |
| Locked shares can't be moved (this transaction **failed**, as it should) | [View](https://stellar.expert/explorer/testnet/tx/f9a0fc5d85f45c5d82b89e4c0298cb2cbab17b46281ab82186bc36ac8ec71626) | `locked_shares_cannot_move_but_free_ones_can` |
| Repaying unlocks everything | [View](https://stellar.expert/explorer/testnet/tx/116924edbdde8320b1a9cf8a9c333e6ce7a5f823e42ed3a1bb3eafc582103f1e) | `repaying_unlocks_everything_and_pays_everyone` |
| After the deadline, the approved buyer gets the shares | [View](https://stellar.expert/explorer/testnet/tx/4317b115de38d629851f4ccc90249f60de853f8da16a234dba1d70eb9a231283) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| The lender is paid in full without ever being approved by the issuer | [View](https://stellar.expert/explorer/testnet/tx/bdfc8ff1658b5df0f5c233e199948f2eef09bbc353cd030335a2b49eccca5d12) | Same test |
| Shares that weren't pledged stay free | [View](https://stellar.expert/explorer/testnet/tx/6ab1e60c5c3b6f450f361c5974035b2d627522a665387cb0545cace091bcc64c) | `default_leaves_unpledged_shares_free` |
| Lenora can't touch shares nobody pledged | | `it_cannot_take_shares_nobody_pledged` |
| Lenora's role can't mint, burn or freeze a wallet | | `it_has_no_issuer_powers` |
| A buyer losing approval doesn't hurt the lender | [Loan closes](https://stellar.expert/explorer/testnet/tx/3e1862060dfe2d0c505d67442edd9eaf5924ac191c9d46c1c1483f41af6537a2), [shares delivered later](https://stellar.expert/explorer/testnet/tx/47a364a382a5d2a304684797c1594cd3276c7d18aa90b5a601240969a614d9bc) | `buyer_losing_approval_does_not_hurt_the_lender` |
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
