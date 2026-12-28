# Adding Lenora to your fund

This guide is for the team that runs a tokenized fund on Stellar. If your asset is an ordinary Stellar asset, Lenora can already lend against it with [a safe for each borrower](architecture.md#ordinary-assets-and-safes), and you have nothing to change. This guide explains the better option, where the shares never leave the holder's wallet. It covers the one permission Lenora asks for, what that permission can and can't do, and how to add it to a token built on OpenZeppelin's regulated token.

## Why a new role is needed

OpenZeppelin's token already knows how to lock part of a balance. In its example, however, the operator who may lock shares may also create them, destroy them and freeze whole wallets. Few issuers would hand all of that to a lending contract, and none should have to.

We split off the small part that a loan needs and called it `lien`. A lien is a claim on property that stays with its owner until a debt is paid.

| | Your `manager` role | The `lien` role |
|---|---|---|
| Lock shares | Any amount in any wallet | Only the exact amount the holder signed for |
| Unlock shares | Any | Only shares locked through this role |
| Move shares | Any | Only shares locked through this role, and only to a holder you approved |
| Create or destroy shares | Yes | No |
| Freeze a wallet | Yes | No |
| Change your rules | Yes | No |

Your token checks these limits itself. It keeps a record of what each holder signed over to each lending contract, so a fault in the lending contract can't reach any other share.

## The change

Everything is in [`contracts/fund-token/src/lib.rs`](../contracts/fund-token/src/lib.rs). It adds about sixty lines to a token that already has access control, and it has three parts.

**1. Remember what was pledged.** One stored number for each pair of holder and lending contract.

```rust
#[contracttype]
enum Key {
    /// Shares that a holder signed over to one lending contract.
    Pledged(Address, Address),
}
```

**2. Recognise the weaker role.** A manager behaves exactly as before. Anyone else needs `lien`.

```rust
fn is_lien_only(e: &Env, operator: &Address) -> bool {
    operator.require_auth();
    if access_control::has_role(e, operator, &MANAGER).is_some() {
        return false;
    }
    access_control::ensure_role(e, &LIEN, operator);
    true
}
```

**3. Check three functions.** They are `freeze_partial_tokens`, `unfreeze_partial_tokens` and `forced_transfer`. When the caller only has `lien`, locking also needs the holder's signature for that exact amount, and the other two can't go beyond what was pledged.

```rust
fn freeze_partial_tokens(e: &Env, user_address: Address, amount: i128, operator: Address) {
    if is_lien_only(e, &operator) {
        require_positive(e, amount);
        user_address.require_auth();
        add_pledge(e, &user_address, &operator, amount);
    }
    RWA::freeze_partial_tokens(e, &user_address, amount);
}
```

Nothing here is specific to Lenora. Any lending contract that speaks to OpenZeppelin's regulated token can use the same role.

## Switching it on and off

```sh
# Allow Lenora to lock shares that holders sign for
stellar contract invoke --id YOUR_FUND --source YOUR_ADMIN --network testnet \
  -- grant_role --account LENORA --role lien --caller YOUR_ADMIN

# Withdraw the permission
stellar contract invoke --id YOUR_FUND --source YOUR_ADMIN --network testnet \
  -- revoke_role --account LENORA --role lien --caller YOUR_ADMIN
```

After you withdraw it, no new loan can start. Open loans can still be repaid, and shares that are locked wait until you unlock them or restore the role.

## Your powers stay as they are

You can still freeze a wallet, take shares back, move a holder to a new wallet or pause the fund. None of these stops a loan from closing, and none of them costs the lender money. If shares are gone when a loan ends unpaid, the approved buyer carries that loss, because they accepted your fund's risk in return for a fee.

## Check it yourself

The seven tests in [`contracts/fund-token/src/test.rs`](../contracts/fund-token/src/test.rs) cover the role from the outside. They show that it can't lock shares without the holder's signature, can't take shares nobody pledged and has none of your powers.
