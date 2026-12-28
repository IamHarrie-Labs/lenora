# Who would use Lenora

Many people already hold regulated funds on Stellar, and very few of them can borrow against what they hold. This page explains who they are and shows where each number comes from.

## The funds are already here

These figures come from Stellar's main network on 28 December 2026. Run `npm run market-size` to read them again. It needs no keys.

| Fund | Accounts allowed to hold it | Shares | Issuer approves each holder | Issuer can take shares back |
|---|---|---|---|---|
| BENJI (Franklin Templeton) | 1,418 | 1,069,185,376 | Yes | Yes |
| USDY (Ondo) | 3,485 | 469,688,336 | No | Yes |
| CETES (Etherfuse) | 1,436 | 35,405,814 | No | Yes |
| USTRY (Etherfuse) | 1,215 | 11,168,034 | No | Yes |

An account is a wallet, so one person or company may have several.

The last column matters most to a lender. Every one of these issuers can take shares back from a wallet, usually because a law or a court requires it. A lender who relies on the shares alone would lose their security on that day. With Lenora the lender is repaid from cash that was set aside before the loan began, so they don't depend on the shares still being there.

## The gap

RedStone studied this market in October 2026 and found that [about 0.1% of the tokenized assets on Stellar were being used as loan collateral](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/). RedStone sells price feeds, and the figure is theirs.

We think the reason is structural. When a loan goes unpaid, somebody has to receive the shares, and the issuer decides who that can be. A lending pool, a lender and the traders who usually buy seized collateral are all outsiders to the fund.

## Three people who need each other

**The holder** has money in a fund and needs cash for a few days or weeks. A small company might keep its reserves in a fund like this and have a supplier to pay on Friday evening, when the fund won't redeem shares until Monday. Borrowing lets it pay on time and keep its position.

**The lender** has dollars and wants a fixed return. They know how much they will be paid and when, and they don't need the issuer's approval, because they are always repaid in dollars.

**The approved buyer** already deals with the issuer. It could be a trading desk, a market maker or another holder who would be glad to own more of the fund slightly below its value. They earn a fee for standing ready, and they are well placed to judge the issuer, which is the risk they take on.

## What it costs

Suppose Ada locks 600 shares and borrows $550 for 30 days.

| | Amount |
|---|---|
| The buyer sets aside | $588.00, which is $0.98 for each share |
| Buyer's fee, 0.5% of that | $2.94 |
| Lender's interest, 1% of the loan | $5.50 |
| Ada's total cost | $8.44, or about 1.5% of what she borrowed |

The rates are examples. Lenders and buyers set their own, and Lenora takes nothing.

## How a fund starts

**USTRY, USDY, CETES and other ordinary Stellar assets** can start without their issuer. One person opens Lenora for the asset, one buyer posts a bid, and loans can begin. Each borrower's pledged shares wait in [a safe of their own](architecture.md#ordinary-assets-and-safes). Nobody has to approve a wallet, or a safe, before it can hold these three, although each company has its own rules about who may buy from it.

**A fund built on OpenZeppelin's regulated token** can go further and keep the shares in the holder's wallet.

1. The issuer adds the `lien` role to its token. The [issuer guide](issuers.md) shows the change, which is about sixty lines.
2. The issuer gives the role to Lenora, and can withdraw it at any time.
3. One approved desk posts a bid, and loans can begin. Holders keep their existing wallets and approvals.

**BENJI** is an ordinary asset whose issuer approves each holder. Lenora would work with it once Franklin Templeton approved the borrowers' safes, so it needs their agreement.

## Why no price feed

In February 2026 somebody pushed up the price of USTRY on Stellar's exchange and used it to [borrow about $10 million from a lending pool](https://blocksec.com/blog/yieldblox-dao-incident-on-stellar-oracle-misconfiguration-enabled-a-10m-drain) that trusted that price. Lenora can't be attacked in this way, because it never reads a price. A borrower can only take what a buyer has already promised in cash.
