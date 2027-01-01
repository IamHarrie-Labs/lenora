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

**In two minutes, as the issuer.** Open [Take the shares back](https://uselenora.vercel.app/try), start a loan and remove every share behind it. The lender is still repaid in full, and the page links to each transaction.

**In four minutes, with four new loans of your own.** This opens them on testnet, checks every balance and prints a link to every transaction.

```sh
npm run demo
npm run demo:safe   # three more, with a test copy of USTRY, in about two minutes
```

The [video](https://youtu.be/Ju6b9g14mak) shows a loan from start to finish in under two minutes, and the [proof page](https://uselenora.vercel.app/proof) compares a missed loan with the same loan from an ordinary lender.

## Every claim and its proof

The transactions come from one run of `npm run demo` and one of `npm run demo:safe` on 29 December 2026.

| Claim | Transaction | Test |
|---|---|---|
| One signature locks the shares and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/d239868d79a657d3e577c23c00206855d3235e1d55545052f151c42b19bd6346) | `borrowing_locks_shares_in_the_borrowers_own_wallet` |
| A locked share can't be moved. This transaction **failed**, as it should | [View](https://stellar.expert/explorer/testnet/tx/96cc21ced39e23c86afa301232d428a383d1cfe0bbb5299694d5818e9526927f) | `locked_shares_cannot_move_but_free_ones_can` |
| Repaying unlocks every share | [View](https://stellar.expert/explorer/testnet/tx/b2e0e68f3115601e8336b4d91190c924ed7116f937a8f0a21438fc924edbd7ea) | `repaying_unlocks_everything_and_pays_everyone` |
| Paying back half of a loan unlocks half of the shares | [View](https://stellar.expert/explorer/testnet/tx/fcadf5f38159308699e5680148014c963c920fb6c5571912ea7770a5d9ac8591) | `paying_part_unlocks_the_same_part` |
| After the deadline, the approved buyer receives the shares | [View](https://stellar.expert/explorer/testnet/tx/fd30be667a4a700d8fdd653792e741e504c78e0d695f7c6cfb013c438a0b560c) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| The issuer can take back every pledged share | [View](https://stellar.expert/explorer/testnet/tx/37109803b179c953c25c28a51056ffdc7c732ee2e7173f2f7cf2bbd3942ae6ec) | `no_issuer_action_can_cost_the_lender_a_dollar` |
| The lender is still repaid in full when that happens | [View](https://stellar.expert/explorer/testnet/tx/97dbbdc97a6a4858a4c54213824ecd7935f588ae0165a36527ebc81681290953) | `the_lender_is_repaid_even_if_the_issuer_removes_shares` |
| The lender collects all four loans in full without ever being approved by the issuer | [View](https://stellar.expert/explorer/testnet/tx/23907d225fca2cce934c3f16d82219a4f54f4f5fc7321dc09833786e82b55122) | `default_repays_the_unapproved_lender_from_the_buyers_cash` |
| With an ordinary loan, a lender who isn't approved receives nothing. This transaction **failed** because the fund refused it | [View](https://stellar.expert/explorer/testnet/tx/28392698ad2df3f7bfd60e60c63facb97f6251d27602572ecc943b3583dfd711) | `an_unapproved_lender_cannot_collect_a_missed_loan` |
| A buyer who loses approval doesn't hold up the lender | [View](https://stellar.expert/explorer/testnet/tx/f4b20acd553045e7398e5c649cbce51338c9b87c9ca5a100c4bf672dad558e99) | `buyer_losing_approval_does_not_hurt_the_lender` |
| That buyer receives the shares once approved again | [View](https://stellar.expert/explorer/testnet/tx/6f7ba99ff34779e2ac0a3323a3f539655d8fb80bafa0bdd07c883eca54a92616) | Same test |
| Shares that weren't pledged stay free | [View](https://stellar.expert/explorer/testnet/tx/a2e790f32e10f51913de050b004e2d5fb363bd1e596f3e1f590d75290efe696f) | `default_leaves_unpledged_shares_free` |
| **With a safe.** One signature moves the shares into the borrower's own safe and delivers the dollars | [View](https://stellar.expert/explorer/testnet/tx/7de7a20b9e734091aa524d428dd009db84306af6a43bc2af6ce66309c3c45338) | `borrowing_moves_the_pledged_shares_into_the_borrowers_own_safe` |
| Repaying brings every share back | [View](https://stellar.expert/explorer/testnet/tx/a86e95d07ca06397f0ac9767506f9ed2ee2984522ff3b056e879ae1a2f765c4b) | `repaying_brings_every_share_back` |
| The issuer can empty one borrower's safe without touching another's | [View](https://stellar.expert/explorer/testnet/tx/c70014c82219ce392cf1e6bbd5e472c2b0a98d3e38244d335e35260d03164772) | `taking_shares_from_one_borrower_never_touches_another` |
| The lender is still repaid in full when that happens | [View](https://stellar.expert/explorer/testnet/tx/738f662df49714c3a039e360e3bc3e8d9c793334017c1556d306f69c823c2760) | `the_lender_is_repaid_even_if_the_issuer_takes_every_pledged_share` |
| After the deadline, the buyer receives the shares in the safe | [View](https://stellar.expert/explorer/testnet/tx/f315316bf95875065e79dbf3a6e456d0cadd6fe0983be63c3ffde3da66b948a5) | `after_the_deadline_the_buyer_gets_the_shares_and_the_lender_the_cash` |
| The lender collects all three loans with a wallet that can't hold the asset | [View](https://stellar.expert/explorer/testnet/tx/739f679f8216354a6886425dda7aad403131d0d412ee3b339e5cf968fed9e981) | Same test |
| Nobody can take shares out of a safe directly |  | `nobody_can_take_shares_out_of_a_safe_directly` |
| No share is lost and no lender goes unpaid, whatever order things happen in |  | `random_histories_never_lose_a_share_or_a_lenders_dollar` |
| A loan closes even if the fund is paused or its rules stop working |  | `the_lender_is_repaid_even_if_the_fund_stops_working` |
| Lenora can't touch shares nobody pledged |  | `it_cannot_take_shares_nobody_pledged` |
| Lenora can't create, destroy or freeze anything |  | `it_has_no_issuer_powers` |
| After any part payment, the buyer's cash still covers what is left |  | `what_is_left_is_always_covered` |
| If the issuer withdraws Lenora's permission, a loan can still be repaid |  | `losing_the_issuers_permission_does_not_block_repayment` |
| Cash always adds up |  | `random_histories_never_lose_or_create_cash` |
| The website and the contract agree on the most someone can borrow |  | `the limit is always covered, and one unit more never is` |

The addresses are in [`deployments/testnet.json`](deployments/testnet.json) and the recorded transactions are in [`proof.json`](deployments/proof.json) and [`proof-safe.json`](deployments/proof-safe.json).

## Your four questions

**Does it build, run and do what the README says?** The three checks above answer this. GitHub also runs 67 contract tests, 31 website tests and the code checks on every change.

**Is it new for Stellar?** Lenora locks shares inside the wallet the issuer has already approved, and repays the lender from cash that was set aside before the loan began. The `lien` role makes this possible. The fund's token keeps its own record of what each holder signed for, so even a faulty lending contract can't reach any other share. [Any issuer can add the role](docs/issuers.md) and any lending contract can use it. Several teams here are working on the same problem, and the table below explains how we differ.

**Who is it for, and would they use it?** [This page](docs/market.md) counts the holders on Stellar's main network, explains what each of the three people gains, and works through the cost of a loan. It works with assets people already hold, such as USTRY and USDY, without a change by their issuers. No issuer has added the `lien` role yet.

**Would another developer trust it and build on it?** [How Lenora is built](docs/architecture.md) sets out the design, the rules that must always hold and the test for each one. [How Lenora protects people](docs/security.md) lists what someone might try and what stops them. The loan contract is under 700 lines and has no owner. Ordinary assets are handled beside it by two small contracts, and the loan contract runs the same code for both kinds of fund.

## Close projects in this hackathon

Several teams are working on this problem, and we learned from reading their work. This is how we understand the differences from their public pages between 28 December 2026 and 1 January 2027.

| Project | How it works | How Lenora differs |
|---|---|---|
| Lienhold | The fund's token keeps a record of pledges, and the shares stay in the holder's wallet. A lender who isn't repaid collects shares | Lenora's lender collects dollars, so they don't need the issuer's approval and don't carry a fall in the price. In return a buyer has to set cash aside. Lienhold also offers margin calls and a public record of who is owed first, which Lenora does not have |
| Perihelion | A buyer's locked cash repays a Blend pool if the shares are frozen or taken back | The lender has the same protection here. Lenora's lender and borrower also agree a fixed rate and length with each other, without a pool |
| Stayput | Shares are locked in a new account that belongs to the borrower, with a buyer's cash locked in advance | This is the closest to Lenora, and for ordinary assets the two are alike. Stayput asks the issuer to approve a new account for each borrower. For funds that add the `lien` role, Lenora locks the shares in the wallet the issuer has already approved |
| Afterhours | A pool lends until the fund next opens, and a missed loan is repaid by redeeming shares with the fund | Lenora's lender is repaid from cash that is already locked, so they don't wait for the fund to open |
| Outro | Buyers lock cash in advance so that a Blend pool can clear a bad loan against a fund | Lenora doesn't use a pool. The shares stay in the holder's wallet or in a safe of their own |
| Oriel | Shares are locked in an Oriel account, and some can be sold if the price falls too far | Lenora reads no price, so only the deadline can end a loan |
| Overdose | Fund shares go into a Blend pool with an approved liquidator | Lenora never pools shares. They stay in the holder's wallet or in a safe of their own |
| Pawn Ticket | The contract holds the token until a fixed date, and the lender receives it if the loan isn't repaid | Lenora's lender is repaid in dollars, so they don't need to be an approved holder |

## Where Lenora stands

Lenora is live on Stellar testnet with our own fund token, dollar and approval list in place of an issuer's, and with our own test copies of USTRY and USDY. We have no connection with the companies that issue the real ones. It hasn't been audited yet, and an independent audit comes before mainnet. The next steps are the first issuer to grant the `lien` role and the first outside users.
