# For judges

**Lenora in one line:** borrow against a tokenized fund that stays in your own wallet, backed by a buyer who has already locked the cash.

## Check it in three minutes

```sh
npm install
npm run demo
```

Node 22 or newer is all you need. The command opens two new loans on Stellar testnet, checks every balance and prints a link for every transaction. For the click-through version, run `npm run dev` and open http://localhost:5199.

## Claims and proof

These transactions come from one run of `npm run demo` on 25 December 2026. Your run will produce its own.

| Claim | Transaction | Test |
|---|---|---|
| One signature locks the shares and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/99543110ed8188f83a6f97413611a8623d7707d56c18140d5c159a103b58c410) | `borrowing_locks_shares_in_the_borrowers_own_wallet` |
| Locked shares can't be moved (this transaction **failed**, as it should) | [View](https://stellar.expert/explorer/testnet/tx/e0b9f1d533c10afb3652de20d0a3915cba2d87d4a93d27448cc7c5064bcccaa0) | `locked_shares_cannot_move_but_free_ones_can` |
| Repaying unlocks everything | [View](https://stellar.expert/explorer/testnet/tx/77a9ddfbca55e0fda20897b0d50e12156c6fa2ea9dc463c0e754b6ff5cfb722c) | `repaying_unlocks_everything_and_pays_everyone` |
| After the deadline, the approved buyer gets the shares | [View](https://stellar.expert/explorer/testnet/tx/d58c0312e9b6b7e8e25fa53003a9e49ab82e4d7098bbe0b97333707c0d0f2a1e) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| The lender is paid in full without ever being approved by the issuer | [View](https://stellar.expert/explorer/testnet/tx/9c169871571e00a9dfb59b6b6f199cce7c78fb4fb2bb3c6e555569bb67ac95d2) | Same test |
| Shares that weren't pledged stay free | [View](https://stellar.expert/explorer/testnet/tx/3948bdfa661af91786327f827b1182a315717d475c4171ed7f3f11311a581d0d) | `default_leaves_unpledged_shares_free` |
| Lenora can't touch shares nobody pledged | | `it_cannot_take_shares_nobody_pledged` |
| Lenora's role can't mint, burn or freeze a wallet | | `it_has_no_issuer_powers` |
| A buyer losing approval doesn't hurt the lender | | `buyer_losing_approval_does_not_hurt_the_lender` |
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
