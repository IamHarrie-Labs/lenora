# For judges

Lenora lets someone borrow against a tokenized fund and keep their shares. The lender is always repaid, because an approved buyer sets the cash aside before the loan begins. It works in two ways. A fund whose token can lock shares keeps them in the holder's own wallet, and for an ordinary Stellar asset such as USTRY they wait in a safe opened for that borrower alone.

## Three ways to check it

**In under a minute, with one command.** It only reads the public ledger. It confirms that the contracts run the code recorded in this repository, that Lenora holds only its narrow permission, that each safe runs the code we tested, and that every transaction below ended the way we say it did.

```sh
npm install
npm run verify
```

**In two minutes, in your browser.** There is nothing to install.

1. Open [uselenora.vercel.app/app](https://uselenora.vercel.app/app) and choose **Create an account**. Your fingerprint, face or device PIN opens it, and it receives 1,000 shares and $1,000 in testnet funds.
2. In **Portfolio**, press the borrow button. The dollars arrive and the shares lock in the same wallet. Repay, and they unlock.
3. Choose **USTRY** at the top, press **Get USTRY** and borrow again. This time the shares wait in your own safe, and **See your safe** opens it on the public ledger.
4. To see a missed deadline, borrow again for five minutes and let the time pass. When you close the loan, the lender is repaid from the buyer's cash and what is left comes to you.

You can also post an offer in **Lend** or stand behind loans in **Buy**. **Activity** links to every transaction.

**In four minutes, with four new loans of your own.** This opens them on testnet, checks every balance and prints a link to every transaction.

```sh
npm run demo
npm run demo:safe   # three more, with a test copy of USTRY, in about two minutes
```

The [video](https://youtu.be/Ju6b9g14mak) shows a loan from start to finish in under two minutes, and the [proof page](https://uselenora.vercel.app/proof) compares a missed loan with the same loan from an ordinary lender.

## Every claim and its proof

The transactions come from one run of `npm run demo` and one of `npm run demo:safe` on 28 December 2026.

| Claim | Transaction | Test |
|---|---|---|
| One signature locks the shares and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/d71f0f7c8d6956774ca076ff34cae0cc80754a9ac73f4ba18c0d5dfaffe96b88) | `borrowing_locks_shares_in_the_borrowers_own_wallet` |
| A locked share can't be moved. This transaction **failed**, as it should | [View](https://stellar.expert/explorer/testnet/tx/ded426588a575593e5bdd2747d265730a3303e4e0218b77198ed187edddaeb83) | `locked_shares_cannot_move_but_free_ones_can` |
| Repaying unlocks every share | [View](https://stellar.expert/explorer/testnet/tx/8fbfefae6dfa25759b243c25add159e6800b08518c13213e27e9b50c62e4a64f) | `repaying_unlocks_everything_and_pays_everyone` |
| After the deadline, the approved buyer receives the shares | [View](https://stellar.expert/explorer/testnet/tx/dbd3dc503fc81470b848ad79bab9325f31c4e7284667d1717a52b1247efa6b05) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| The issuer can take back every pledged share | [View](https://stellar.expert/explorer/testnet/tx/bef8f3d2c26318690c74fea2ca2c8ba25c19efa7b1b6e4f062041aaaa7fd2fa6) | `no_issuer_action_can_cost_the_lender_a_dollar` |
| The lender is still repaid in full when that happens | [View](https://stellar.expert/explorer/testnet/tx/8ef7b9a23d67fe14ddcbeff13b828a249067dfdbabd7a0799ad2ba733d06afcb) | `the_lender_is_repaid_even_if_the_issuer_removes_shares` |
| The lender collects all four loans in full without ever being approved by the issuer | [View](https://stellar.expert/explorer/testnet/tx/4daa07f02972ae41ecfc9127daeef84d7ee1e6501c599179b23d0879bacbfc99) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| With an ordinary loan, a lender who isn't approved receives nothing. This transaction **failed** because the fund refused it | [View](https://stellar.expert/explorer/testnet/tx/d9be64ec4233f90a3f43d3d35bd85a81c21a80c69810ced42bb30648d70bfa72) | `an_unapproved_lender_cannot_collect_a_missed_loan` |
| A buyer who loses approval doesn't hold up the lender | [View](https://stellar.expert/explorer/testnet/tx/5fe2bfe751371c6bb36ca0f19a31611b5e261ad3d56d755918933babf59d6ca7) | `buyer_losing_approval_does_not_hurt_the_lender` |
| That buyer receives the shares once approved again | [View](https://stellar.expert/explorer/testnet/tx/43a6773ce32f622e368a5082d529182deb0e556b8b55c6e938ec4cbe97169f2c) | Same test |
| Shares that weren't pledged stay free | [View](https://stellar.expert/explorer/testnet/tx/e4e754768641a5e851b7953dde53e03f1c3a30c7352da4c7d29d1dc1514baaad) | `default_leaves_unpledged_shares_free` |
| **With a safe.** One signature moves the shares into the borrower's own safe and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/10f241d11fa4aaa5aafdb1fe1d01a2f8dbc3e57aec6894508bdd01dda230acd8) | `borrowing_moves_the_pledged_shares_into_the_borrowers_own_safe` |
| Repaying brings every share back | [View](https://stellar.expert/explorer/testnet/tx/f1bac0a96a5ad3a05ec329a6578a243dc7c593a7faaad13cb08b8d205c40c63c) | `repaying_brings_every_share_back` |
| The issuer can empty one borrower's safe without touching another's | [View](https://stellar.expert/explorer/testnet/tx/4f772ac704b90358daedb10d0ca39b27876a1c7ece871754ae0bb2b9ed570abb) | `taking_shares_from_one_borrower_never_touches_another` |
| The lender is still repaid in full when that happens | [View](https://stellar.expert/explorer/testnet/tx/cdb4f7dd81ce58a369bf78f4a3ad3f58535f158ca0b77afec92a793768b9d1fc) | `the_lender_is_repaid_even_if_the_issuer_takes_every_pledged_share` |
| After the deadline, the buyer receives the shares in the safe | [View](https://stellar.expert/explorer/testnet/tx/3b4753025c99f9061a24793fbfb0d71daec92703781cc67b27cb0816c4916dab) | `after_the_deadline_the_buyer_gets_the_shares_and_the_lender_the_cash` |
| The lender collects all three loans with a wallet that can't hold the asset | [View](https://stellar.expert/explorer/testnet/tx/fa71fddc2cd9bad8291fd2b07a30c5f22e3bd0e9eef42306efda51e65f00ab6a) | Same test |
| Nobody can take shares out of a safe directly |  | `nobody_can_take_shares_out_of_a_safe_directly` |
| No share is lost and no lender goes unpaid, whatever order things happen in |  | `random_histories_never_lose_a_share_or_a_lenders_dollar` |
| A loan closes even if the fund is paused or its rules stop working |  | `the_lender_is_repaid_even_if_the_fund_stops_working` |
| Lenora can't touch shares nobody pledged |  | `it_cannot_take_shares_nobody_pledged` |
| Lenora can't create, destroy or freeze anything |  | `it_has_no_issuer_powers` |
| If the issuer withdraws Lenora's permission, a loan can still be repaid |  | `losing_the_issuers_permission_does_not_block_repayment` |
| Cash always adds up |  | `random_histories_never_lose_or_create_cash` |
| The website and the contract agree on the most someone can borrow |  | `the limit is always covered, and one unit more never is` |

The addresses are in [`deployments/testnet.json`](deployments/testnet.json) and the recorded transactions are in [`proof.json`](deployments/proof.json) and [`proof-safe.json`](deployments/proof-safe.json).

## Your four questions

**Does it build, run and do what the README says?** The three checks above answer this. GitHub also runs 60 contract tests, 22 website tests and the code checks on every change.

**Is it new for Stellar?** Lenora combines two protections. The holder's shares are locked in their own wallet or in a safe of their own, and the lender is repaid from cash that was set aside before the loan began. Other teams here have built one or the other, and we haven't found a project that joins them. The part others can reuse is the `lien` role, which [any issuer can add](docs/issuers.md) and any lending contract can use.

**Who is it for, and would they use it?** [This page](docs/market.md) counts the holders on Stellar's main network, explains what each of the three people gains, and works through the cost of a loan. It works with assets people already hold, such as USTRY and USDY, without a change by their issuers. No issuer has added the `lien` role yet.

**Would another developer trust it and build on it?** [How Lenora is built](docs/architecture.md) sets out the design, the rules that must always hold and the test for each one. The loan contract is about 600 lines and has no owner. Support for ordinary assets was added beside it in two small contracts, and the loan contract didn't change by a single byte.

## Close projects in this hackathon

Several teams are working on this problem, and we learned from reading their work. This is how we understand the differences from their public pages on 28 December 2026.

| Project | How it works | How Lenora differs |
|---|---|---|
| Lienhold | The fund's token keeps a record of pledges, and the shares stay in the holder's wallet. A lender who isn't repaid collects shares | Lenora's lender collects dollars, so they don't need the issuer's approval and don't carry a fall in the price. In return a buyer has to set cash aside. Lienhold also offers margin calls and a public record of who is owed first, which Lenora does not have |
| Perihelion | A buyer's locked cash repays a Blend pool if the shares are frozen or taken back | The lender has the same protection here. Lenora's lender and borrower also agree a fixed rate and length with each other, without a pool |
| Stayput | Shares are locked in a new account that belongs to the borrower, with a buyer's cash locked in advance | For ordinary assets the two are close, since Lenora also keeps the shares in a contract that belongs to one borrower. For funds that add the `lien` role, Lenora goes further and locks them in the wallet the issuer has already approved |
| Oriel | Shares are locked in an Oriel account, and some can be sold if the price falls too far | Lenora reads no price, so only the deadline can end a loan |
| Overdose | Fund shares go into a Blend pool with an approved liquidator | Lenora never pools shares. They stay in the holder's wallet or in a safe of their own |
| Pawn Ticket | The contract holds the token until a fixed date, and the lender receives it if the loan isn't repaid | Lenora's lender is repaid in dollars, so they don't need to be an approved holder |

## Where Lenora stands

Lenora is live on Stellar testnet with our own fund token, dollar and approval list in place of an issuer's, and with our own test copies of USTRY and USDY. We have no connection with the companies that issue the real ones. It hasn't been audited yet, and an independent audit comes before mainnet. The next steps are the first issuer to grant the `lien` role and the first outside users.
