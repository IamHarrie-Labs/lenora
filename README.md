<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/public/logo-dark.svg">
  <img src="web/public/logo.svg" alt="" width="260">
</picture>

# Lenora

**Borrow against your fund. It never leaves your wallet unless you default.**

Lenora is a lending contract for tokenized funds on Stellar. Your shares lock in your own wallet and the dollars arrive in the same transaction. Repay and they unlock. Miss the deadline and they go to a buyer the fund's issuer approved, who has already locked the cash.

[![Watch the Lenora demo video](docs/demo-video.jpg)](https://youtu.be/Ju6b9g14mak)

**[Watch the demo video](https://youtu.be/Ju6b9g14mak)** (1 minute 51 seconds)

**Open the app: [uselenora.vercel.app](https://uselenora.vercel.app)**. Open an account with your fingerprint, face or device PIN, or connect a Stellar wallet. It is set up for you in seconds.

Built for Stellar Hacks: Full Orbit. Lenora is live on **Stellar testnet**, and we are working towards an independent audit before it opens on mainnet.

## How to run

You need Node 22 or newer. No wallet, keys, `.env` file or Rust.

```sh
npm install
npm run demo
```

In about four minutes, this opens three real loans on testnet. One is repaid and two default, one of them after the buyer loses the issuer's approval. It also misses a loan from an ordinary lender, to show what goes wrong without Lenora. It checks every balance, prints a link for every transaction, and exits with an error if anything is off.

To use the app, open [uselenora.vercel.app/app](https://uselenora.vercel.app/app), or run `npm run dev` and open http://localhost:5199. Choose **Create an account** to open one with a passkey, or connect Varial (formerly Freighter), xBull or Albedo, set to testnet. A new account is opened, approved and given 1,000 shares and $1,000 in testnet funds. Then you can:

- **Borrow** against your shares, and repay or let the deadline pass
- **Lend** at your own rate and length
- **Buy**: lock cash at a fixed price per share, for a fee
- See your **activity**, with a link to every transaction

The [proof page](https://uselenora.vercel.app/proof) runs the same missed loan twice: the ordinary lender gets nothing, and the Lenora lender is paid in full.

Judging this? [JUDGES.md](JUDGES.md) maps each claim to its proof.

## The problem

Tokenized funds are regulated. The issuer approves every holder and can freeze or take back shares. That breaks ordinary lending: a lender who isn't an approved holder can't receive the collateral, and neither can most people who might buy it. In October 2026, [about 0.1% of tokenized assets on Stellar were being used as loan collateral](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/).

**Who it's for:**

- **Fund holders** who need cash for a while and don't want to redeem.
- **Lenders** who want to lend against funds they aren't approved to hold.
- **Approved buyers**, such as trading desks, who earn a fee for promising a price.

## How a loan works

| Step | Who | What happens |
|---|---|---|
| Offer | Lender | Locks dollars and sets the interest and length. Needs no issuer approval |
| Bid | Approved buyer | Locks dollars and sets a fixed price per share, for a fee |
| Borrow | Borrower | Signs once. Shares lock in their wallet and the dollars arrive |
| Repay | Borrower | Before the deadline: shares unlock, the lender is paid, the buyer's cash is freed |
| Settle | Anyone | After the deadline: the buyer gets the pledged shares, their cash repays the lender, and the borrower gets what's left |

**Always covered.** A loan opens only if the buyer's locked cash is at least what the borrower will owe.

**No price feed.** Only the deadline decides a default, so there is no price to manipulate.

**Nobody can block a repayment.** Lenders and buyers are credited and collect later. Otherwise one could refuse to receive cash, and force a default. If the issuer withdraws Lenora's permission mid-loan, repaying still works, and the shares unlock later.

## The narrow permission

An issuer has to let Lenora lock shares. OpenZeppelin's example token bundles that power with minting, burning and freezing wallets. Our fund token adds a second role, `lien`, that can only:

- lock shares when the holder signs for that exact amount,
- unlock shares it locked, and
- move shares it locked.

The token keeps its own record of what each holder signed for. Even a faulty lending contract with this role couldn't touch another share.

## What's in here

| Path | What it is |
|---|---|
| `contracts/lenora` | The loan contract |
| `contracts/fund-token` | OpenZeppelin's regulated token 0.8.0, plus the `lien` role |
| `contracts/ordinary-loan` | A plain collateral loan, only for the comparison |
| `contracts/issuer-rules` | A plain list of approved holders, standing in for an issuer's checks |
| `contracts/test-dollar`, `contracts/demo-faucet` | The testnet dollar, and the contract that sets up new testnet accounts |
| `web` | The website and app. They read and write the ledger directly, with no server of ours |
| `scripts` | The demo, deploy, market and mainnet launch commands |
| `deployments` | Contract addresses and code hashes for each network |

## Run the tests

You need Rust.

```sh
cargo test --workspace
```

There are 38 tests. One plays 200 random histories of loans, repayments, defaults and lost approvals, and checks that all cash and every locked share is accounted for.

On Windows, use WSL or the Microsoft C++ build tools. The GNU toolchain can't link the test build.

## Build and deploy your own copy

You also need the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```sh
stellar contract build
npm run deploy
```

This makes a throwaway issuer account, deploys all six contracts to testnet and saves their addresses. Then run `npm run record` to refresh the comparison result that the website shows first. No secrets are needed or stored.

`npm run market` posts the offers and bids the app starts with. It keeps their testnet keys in `.env.market.json`, which git ignores.

## Mainnet

The same website and scripts run on either network, and mainnet uses USDC. An independent audit comes before the public mainnet launch.

```sh
npm run launch                  # check everything and show the cost; sends nothing
npm run launch -- --rehearse    # the same launch on testnet, with free XLM
npm run launch -- --send        # the real thing
```

The launch refuses to deploy code that differs from what ran on testnet, and carries on where it stopped if it is interrupted. It needs a funded account in `.env.mainnet`, and either a real fund whose issuer grants the `lien` role or our own pilot fund. Build the website with `VITE_NETWORK=mainnet` afterwards.

## Testnet and mainnet

| Piece | On testnet today | On mainnet |
|---|---|---|
| Loan contract | Live | The same code |
| Fund | Our own fund token, built on OpenZeppelin's regulated token | A fund whose issuer grants the `lien` role |
| Dollar | Our own testnet dollar | USDC |
| Passkey accounts | OpenZeppelin's smart account contract, through Stellar's Smart Account Kit. Your browser keeps a separate testnet account that pays the network fees | The same contract, with a fee sponsor |
| Approvals | A list of approved holders that new accounts join automatically | The issuer's own checks |
| Loans, refusals and defaults | Real transactions between separate accounts | The same |

The ordinary loan in the comparison is a standard collateral contract we wrote for it.

## How it behaves in every case

- **The issuer keeps its legal powers.** It can unlock or remove pledged shares, as with any regulated fund. Lenora detects this (`lock_intact`) and refuses that wallet new loans. If shares are gone at default, the buyer pays for those left and the lender's repayment is smaller.
- **The buyer's price is fixed.** The buyer pays it at default whatever the fund is worth that day, and earns the fee either way.
- **If the buyer loses approval**, the lender is still repaid from the buyer's cash. The shares stay locked until they can be delivered. Whoever sends that `settle` must raise the write limit above what the dry run suggests, and the website and scripts do this for you.
- **If the issuer withdraws Lenora's permission**, open loans can still be repaid and the debt is gone for good. The shares stay locked until the issuer restores the permission or unlocks them.
- **If the issuer removes shares after a default**, while they wait for a buyer who lost approval, the buyer has already paid and accepts what is left.
- **The deadline is exact to the second.** A payment before it is always accepted.
- **Classic Stellar assets** freeze as a whole balance, so they would need a separate account for pledged shares.
- **The app reads the market from recent events.** Stellar's public servers keep about a week of them, and your browser remembers who it has seen. An indexer is the next step as the market grows.

## License

MIT
