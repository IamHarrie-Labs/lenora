<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/public/logo-dark.svg">
  <img src="web/public/logo.svg" alt="Lenora" width="260">
</picture>

# Borrow without letting go.

Suppose you keep your savings in a fund, and on a Friday evening you need cash that the fund can't pay out until Monday. You could sell your shares and lose your place in the fund. Lenora lets you borrow dollars against the shares and keep them.

It does this by bringing in a third person. Before your loan begins, a buyer the fund already trusts agrees on a price for the shares and sets the cash aside. If you repay, your shares unlock and the buyer's cash is released. If you don't, that cash repays the lender in full.

[![Watch the Lenora video](docs/demo-video.jpg)](https://youtu.be/Ju6b9g14mak)

**[Open the app](https://uselenora.vercel.app/app)** with your fingerprint, your face or your device PIN. You don't need a wallet, and your account is ready in about ten seconds. You can also [watch the video](https://youtu.be/Ju6b9g14mak), which takes under two minutes.

Lenora is live on Stellar testnet and was built for Stellar Hacks: Full Orbit. We are working towards an independent audit, which comes before mainnet.

## Lenora in one minute

| Question | Answer | See for yourself |
|---|---|---|
| Who is it for? | People who hold a tokenized fund and need dollars for a few days or weeks | [Who holds these funds](docs/market.md) |
| Does it work? | Open a loan, play the issuer, take back every share, and watch the lender still be repaid | [Try it in two minutes](https://uselenora.vercel.app/try), without a wallet |
| Can you check it? | One command compares the running code and 18 recorded transactions with the public ledger, and needs no keys | `npm run verify` |
| How is it tested? | 67 contract tests and 31 website tests run on every change. Three of them play 510 random loan histories, and in 270 of those the issuer also takes shares back or blocks wallets | [How Lenora protects people](docs/security.md) |
| Can others use it? | Any issuer can add the `lien` role, and any lending contract can use it | [Guide for issuers](docs/issuers.md) |

## The problem we work on

A tokenized fund is an ordinary fund whose shares are recorded on a public ledger. The company behind it, called the issuer, usually has to know who holds each share, and it can take shares back when the law requires it.

This makes lending difficult. If a borrower disappears, the lender can't take the shares, because the issuer never approved the lender. The people who normally buy seized collateral are in the same position. We think this is a large part of the reason that [only about 0.1% of the tokenized assets on Stellar](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) were being used as loan collateral in October 2026.

The holders are already here. On Stellar's main network, Franklin Templeton's BENJI fund alone has [1,418 approved accounts holding more than a billion shares](docs/market.md).

## What is new

Lenora joins two protections. The holder's shares are kept apart and safe, and the lender is certain of the dollars. What we add to Stellar is a way to do this inside the wallet the issuer has already approved, so the holder doesn't need a new account and the issuer doesn't have to approve one.

**Your shares are never mixed with anyone else's.** Lenora has no pool of collateral. What happens to your shares depends on the kind of fund you hold, and both kinds run today.

- If the fund's token can lock shares, they stay in the wallet you already have. The token locks the exact number you signed for, in the place where the issuer has already approved you to hold them.
- If the fund is an ordinary Stellar asset, as USTRY and USDY are, the token can't lock part of a balance. The shares you pledge wait in a safe opened for you alone, and they can only leave it to come back to you or to go to your buyer after a missed deadline. The issuer doesn't have to change anything.

**The lender is repaid in every case.** The cash is locked before the loan opens, so the lender doesn't depend on the borrower, on the market, or on the shares still being there. In [this loan](https://stellar.expert/explorer/testnet/tx/97dbbdc97a6a4858a4c54213824ecd7935f588ae0165a36527ebc81681290953) the issuer took back every pledged share, and the lender still received the full amount with interest.

**A falling price can't take your shares.** Lenora never reads a market price. Your deadline is the only thing that can end a loan, and a payment made before it is always accepted.

**The issuer gives up very little.** For funds that lock shares inside a wallet, we separated the small permission a loan needs from the powers an issuer keeps. We call it a `lien`, and it adds about sixty lines to OpenZeppelin's regulated token. [Any issuer can add it](docs/issuers.md), and any lending contract can use it.

## See the proof

You can [take the shares back yourself](https://uselenora.vercel.app/try). The page opens a real test loan, lets you play the issuer and remove every share behind it, and shows what the lender receives. It takes about two minutes and you don't need a wallet.

You can also [check any Stellar address](https://uselenora.vercel.app/check) to see the USTRY, USDY and BENJI it really holds on the main network and what those shares could borrow.

Each of these is a transaction on Stellar's public ledger, recorded on 29 December 2026.

| What happened | Transaction |
|---|---|
| One signature locked 600 shares and delivered the dollars | [View](https://stellar.expert/explorer/testnet/tx/d239868d79a657d3e577c23c00206855d3235e1d55545052f151c42b19bd6346) |
| The borrower tried to move a locked share, and Stellar refused | [View](https://stellar.expert/explorer/testnet/tx/96cc21ced39e23c86afa301232d428a383d1cfe0bbb5299694d5818e9526927f) |
| The loan was repaid and every share unlocked | [View](https://stellar.expert/explorer/testnet/tx/b2e0e68f3115601e8336b4d91190c924ed7116f937a8f0a21438fc924edbd7ea) |
| Another loan went unpaid, and the approved buyer received the shares | [View](https://stellar.expert/explorer/testnet/tx/fd30be667a4a700d8fdd653792e741e504c78e0d695f7c6cfb013c438a0b560c) |
| The issuer took back every share pledged for a third loan | [View](https://stellar.expert/explorer/testnet/tx/37109803b179c953c25c28a51056ffdc7c732ee2e7173f2f7cf2bbd3942ae6ec) |
| That loan closed, and the lender was still repaid in full | [View](https://stellar.expert/explorer/testnet/tx/97dbbdc97a6a4858a4c54213824ecd7935f588ae0165a36527ebc81681290953) |
| An ordinary lender with the same fund was refused the shares and received nothing | [View](https://stellar.expert/explorer/testnet/tx/28392698ad2df3f7bfd60e60c63facb97f6251d27602572ecc943b3583dfd711) |

These come from a test copy of USTRY, whose pledged shares wait in a safe.

| What happened | Transaction |
|---|---|
| One signature moved 400 USTRY into the borrower's own safe and delivered the dollars | [View](https://stellar.expert/explorer/testnet/tx/7de7a20b9e734091aa524d428dd009db84306af6a43bc2af6ce66309c3c45338) |
| The loan was repaid and every USTRY came back | [View](https://stellar.expert/explorer/testnet/tx/a86e95d07ca06397f0ac9767506f9ed2ee2984522ff3b056e879ae1a2f765c4b) |
| The issuer emptied one borrower's safe, and another borrower's safe was untouched | [View](https://stellar.expert/explorer/testnet/tx/c70014c82219ce392cf1e6bbd5e472c2b0a98d3e38244d335e35260d03164772) |
| That loan closed, and the lender was still repaid in full | [View](https://stellar.expert/explorer/testnet/tx/738f662df49714c3a039e360e3bc3e8d9c793334017c1556d306f69c823c2760) |

You can check all of them, and the code that is running, with one command that only reads:

```sh
npm install
npm run verify
```

[JUDGES.md](JUDGES.md) connects every claim we make to its transaction and its test.

## How to run it

You need Node 22 or newer. You don't need a wallet, any keys or an `.env` file.

```sh
npm install
npm run dev       # the website and app, at http://localhost:5199
npm run demo      # four real loans on testnet, in about four minutes
npm run demo:safe # three more, with a test copy of USTRY and a safe for each borrower
```

The demo repays one loan and lets three go unpaid. In one of those the issuer takes the shares back, and in another the buyer loses approval. It checks every balance, prints a link to every transaction, and stops with an error if anything is off.

In the app you choose a fund, and then you can borrow, lend, or stand behind other people's loans as a buyer. A new account receives 1,000 shares and $1,000 in testnet funds. If you already use a Stellar wallet, you can connect Varial (formerly Freighter), xBull or Albedo instead, set to testnet.

## How a loan works

| Step | Who | What happens |
|---|---|---|
| Offer | Lender | Sets dollars aside and chooses the interest and the length |
| Bid | Approved buyer | Sets dollars aside at a fixed price for each share, for a fee |
| Borrow | Borrower | Signs once. The shares lock in their wallet and the dollars arrive in the same transaction |
| Repay | Borrower | Pays before the deadline, all at once or in parts. Paying half unlocks half of the shares |
| Settle | Anyone | After the deadline, the lender is repaid in full, the buyer receives the shares, and the borrower receives what is left |

Suppose Ada locks 600 shares and borrows $550 at 1% interest, and a buyer has promised $0.98 for each share.

| | If Ada repays | If Ada doesn't |
|---|---|---|
| Ada | Pays $555.50 and her shares unlock | Gives up the shares and receives $32.50 |
| The lender | Receives $555.50 | Receives $555.50 |
| The buyer | Gets their $588.00 back | Pays $588.00 and receives 600 shares |

The lender's result is the same in both columns, and that is the purpose of the design. The buyer also earns a fee of $2.94 either way.

## What each person takes on

We would like everyone to know what they are agreeing to, so here is each side in plain terms.

- **The borrower** can lose the pledged shares by missing the deadline. The interest covers the whole loan, so repaying early costs the same.
- **The lender** gives up the use of the money until the loan ends.
- **The buyer** pays the agreed price even if the fund is worth less that day. If the issuer has taken shares back, the buyer still repays the lender and receives the shares that remain. The fee is their payment for carrying this, so a buyer should know the issuer.
- **The issuer** keeps every power it has. It can withdraw Lenora's permission at any time, and open loans can still be repaid in full.

Two details matter to developers. Whoever closes a loan while the buyer can't receive shares must raise the transaction's write limit above what the dry run suggests, which the website and scripts do for you. The app also reads the market from recent events, and Stellar's public servers keep about a week of them.

## What runs today

| Piece | On testnet today | On mainnet |
|---|---|---|
| Loan contract | [Live](https://stellar.expert/explorer/testnet/contract/CDGZTFGEB3CHDYL7Z5YANMLDT3E5VYBP5G6EZXWXM6U7UYQ2EXMBUI4M) | The same code |
| Ordinary assets | Our test copies of USTRY and USDY, each with [its own loan contract](https://stellar.expert/explorer/testnet/contract/CBIOAGAPCCSVSV6QI5NRNKKP2MHQ7XR7OJFJDD53BL5RCCXFJUDVUNRA) and [safes](https://stellar.expert/explorer/testnet/contract/CADGYZB4CZGJ245QO2GVCXHIQW4JJC4BTQGHMJ5TWZPYMK4UUAUQM47V) | The real USTRY and USDY |
| Fund that locks shares | [Our own fund token](https://stellar.expert/explorer/testnet/contract/CCZAG4NMSI73NVMQATERLZ5E4XLGKLR76YG2WPKRU55KZY2B7EH5FWAY), built on OpenZeppelin's | A fund whose issuer grants the `lien` role |
| Dollar | [Our own testnet dollar](https://stellar.expert/explorer/testnet/contract/CBK4CLHNFY4JU2Z54M45JY4FXN23Z535UYLYR5ERXH3RLDHPNLFGT3EL) | USDC |
| Approvals | [A list of holders](https://stellar.expert/explorer/testnet/contract/CB3THPGZPIB6PYLPJ5K574DBMGBMR7FCEVHVIL4O7MPYUGO6KTCCNTYW) that new accounts join by themselves | The issuer's own checks |
| Passkey accounts | OpenZeppelin's account contract, through Stellar's Smart Account Kit | The same, with a sponsor for network fees |

The loans, refusals and defaults are real transactions between separate accounts. The [ordinary loan](https://stellar.expert/explorer/testnet/contract/CDBKWOUU455QININCXFVFISORADXJEPNYKA22MDIACEKVRTXVZL3J7KT) we compare ourselves with is a standard collateral contract that we wrote for the purpose. The copies of USTRY and USDY are ordinary Stellar assets that we issued, with the same powers to block a wallet and take shares back that the real issuers have. We have no connection with those issuers. No fund has added the `lien` role yet, and finding the first one is a next step.

The launch commands for mainnet are ready. They check everything and show the cost, and they send nothing until you ask them to.

```sh
npm run launch -- USTRY                 # check everything and show the cost
npm run launch -- USTRY --rehearse      # the same launch on testnet
npm run first-loan -- USTRY --rehearse  # one small loan, opened and repaid
```

## For developers

| Command | What it does |
|---|---|
| `cargo test --workspace` | Runs the 67 contract tests |
| `npm test` | Runs the 31 website tests |
| `npm run lint` | Checks the website and script code |
| `npm run verify` | Compares this repository with the public ledger |
| `npm run market-size` | Counts who holds regulated funds on Stellar's main network |

The contract tests include 510 random histories. In 270 of them the issuer takes shares back and blocks wallets in random order, and the lender is always repaid to the last unit. [How Lenora protects people](docs/security.md) lists what someone might try, what stops them and the test for each. The website's tests check that its sums match the contract's, because someone decides what to sign from those numbers.

| Path | What is there |
|---|---|
| [`contracts/lenora`](contracts/lenora/src/lib.rs) | The loan contract |
| [`contracts/safes`](contracts/safes/src/lib.rs), [`contracts/safe`](contracts/safe/src/lib.rs) | A safe for each borrower, so Lenora works with ordinary Stellar assets |
| [`contracts/fund-token`](contracts/fund-token/src/lib.rs) | OpenZeppelin's regulated token 0.8.0 with the `lien` role |
| `contracts/issuer-rules`, `contracts/test-dollar`, `contracts/demo-faucet`, `contracts/demo-issuer` | Stand-ins for the issuer and the dollar on testnet |
| `contracts/ordinary-loan` | The loan we compare ourselves with |
| `web` | The website and app |
| `scripts` | The commands on this page |
| `deployments` | Contract addresses, code fingerprints and recorded transactions |

[How Lenora is built](docs/architecture.md) explains the design and the reasons behind it. To put up your own copy you also need Rust and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```sh
stellar contract build
npm run deploy                  # six new contracts on testnet, with a throwaway key
npm run deploy:funds            # test copies of USTRY and USDY, with their safes
npm run market                  # the offers and bids the app starts with
npm run demo -- --save          # record fresh proof for `npm run verify`
npm run demo:safe -- --save     # the same for loans with a safe
```

On Windows, run the Rust commands in WSL or with the Microsoft C++ build tools installed.

## License

MIT
