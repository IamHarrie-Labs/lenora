//! Lets Lenora lend against ordinary Stellar assets, such as USTRY or USDY.
//!
//! These assets can't lock part of a balance inside a wallet. Pledged shares go
//! into a safe instead. Every borrower has a safe of their own, so an issuer who
//! takes shares back from one borrower can never touch another's.
//!
//! To Lenora this contract looks like a fund that locks shares by itself. It
//! answers the same calls as OpenZeppelin's regulated token, and the loan
//! contract needs no change. Here "frozen" shares are the ones in the safe.
//!
//! One deployment serves one asset and one Lenora contract. It has no owner, and
//! its settings can't change.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error,
    token::{StellarAssetClient, TokenClient},
    xdr::ToXdr,
    Address, BytesN, ContractExecutable, Env,
};

#[cfg(test)]
mod test;

const DAY_IN_LEDGERS: u32 = 17_280;

// Numbered apart from Lenora's own errors, so an app can tell them apart.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum SafesError {
    /// Only the Lenora contract named at deployment may lock or release shares.
    NotLenora = 40,
    /// The buyer's wallet can't receive this asset, for example because it
    /// hasn't added it.
    BuyerCannotHold = 41,
    NotEnoughShares = 42,
    AmountNotPositive = 43,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub asset: Address,
    pub lenora: Address,
    /// The code every new safe runs.
    pub safe_code: BytesN<32>,
}

#[contracttype]
enum Key {
    Config,
}

/// A borrower's safe was opened.
#[contractevent]
pub struct SafeOpened {
    #[topic]
    pub holder: Address,
    pub safe: Address,
}

#[contractclient(name = "SafeClient")]
pub trait SafeInterface {
    fn send(e: Env, to: Address, amount: i128);
}

#[contract]
pub struct Safes;

#[contractimpl]
impl Safes {
    pub fn __constructor(e: &Env, asset: Address, lenora: Address, safe_code: BytesN<32>) {
        e.storage().instance().set(&Key::Config, &Config { asset, lenora, safe_code });
    }

    pub fn config(e: &Env) -> Config {
        e.storage().instance().extend_ttl(59 * DAY_IN_LEDGERS, 60 * DAY_IN_LEDGERS);
        e.storage().instance().get(&Key::Config).unwrap()
    }

    /// Where `holder`'s pledged shares are kept. The address is known before the
    /// safe exists, and only this contract can ever open it.
    pub fn safe_of(e: &Env, holder: Address) -> Address {
        e.deployer().with_current_contract(salt(e, &holder)).deployed_address()
    }

    // ---- What Lenora asks a fund ----

    /// Shares in `holder`'s safe.
    pub fn balance(e: &Env, id: Address) -> i128 {
        TokenClient::new(e, &Self::config(e).asset).balance(&Self::safe_of(e, id))
    }

    /// The same as `balance`, because a safe holds only pledged shares.
    pub fn get_frozen_tokens(e: &Env, user_address: Address) -> i128 {
        Self::balance(e, user_address)
    }

    /// True if the issuer has blocked this wallet from using the asset.
    pub fn is_frozen(e: &Env, user_address: Address) -> bool {
        authorized(e, &user_address) == Some(false)
    }

    /// This contract checks buyers itself.
    pub fn identity_verifier(e: &Env) -> Address {
        e.current_contract_address()
    }

    /// Fails unless this wallet could receive the shares today.
    pub fn verify_identity(e: &Env, account: Address) {
        if authorized(e, &account) != Some(true) {
            panic_with_error!(e, SafesError::BuyerCannotHold);
        }
    }

    /// Move `amount` from the holder's wallet into their safe. The holder has to
    /// sign for it.
    pub fn freeze_partial_tokens(e: &Env, user_address: Address, amount: i128, operator: Address) {
        let config = require_lenora(e, &operator);
        user_address.require_auth();
        require_positive(e, amount);
        let asset = TokenClient::new(e, &config.asset);
        // An asset fails with a number that means something else to Lenora.
        if asset.try_balance(&user_address).ok().and_then(Result::ok).unwrap_or(0) < amount {
            panic_with_error!(e, SafesError::NotEnoughShares);
        }
        let safe = open_safe(e, &user_address, &config);
        asset.transfer(&user_address, &safe, &amount);
    }

    /// Give `amount` back to the holder.
    pub fn unfreeze_partial_tokens(
        e: &Env,
        user_address: Address,
        amount: i128,
        operator: Address,
    ) {
        Self::forced_transfer(e, user_address.clone(), user_address, amount, operator);
    }

    /// Send `amount` from `from`'s safe to `to`.
    pub fn forced_transfer(e: &Env, from: Address, to: Address, amount: i128, operator: Address) {
        require_lenora(e, &operator);
        require_positive(e, amount);
        SafeClient::new(e, &Self::safe_of(e, from)).send(&to, &amount);
    }
}

fn require_lenora(e: &Env, operator: &Address) -> Config {
    let config = Safes::config(e);
    if *operator != config.lenora {
        panic_with_error!(e, SafesError::NotLenora);
    }
    operator.require_auth();
    config
}

fn require_positive(e: &Env, amount: i128) {
    if amount <= 0 {
        panic_with_error!(e, SafesError::AmountNotPositive);
    }
}

/// Whether the issuer lets this wallet use the asset. None if the wallet hasn't
/// added it, or doesn't exist.
fn authorized(e: &Env, who: &Address) -> Option<bool> {
    let asset = Safes::config(e).asset;
    StellarAssetClient::new(e, &asset).try_authorized(who).ok().and_then(Result::ok)
}

fn salt(e: &Env, holder: &Address) -> BytesN<32> {
    e.crypto().sha256(&holder.to_xdr(e)).to_bytes()
}

fn open_safe(e: &Env, holder: &Address, config: &Config) -> Address {
    let deployer = e.deployer().with_current_contract(salt(e, holder));
    let safe = deployer.deployed_address();
    if !safe.exists() {
        let keeper = e.current_contract_address();
        // Pinned to this exact code, so nobody can change how a safe behaves later.
        let code = ContractExecutable::Wasm(config.safe_code.clone());
        deployer.deploy_contract(code, (keeper, config.asset.clone()));
        SafeOpened { holder: holder.clone(), safe: safe.clone() }.publish(e);
    }
    // Longer than any loan can last.
    e.deployer().extend_ttl(safe.clone(), 59 * DAY_IN_LEDGERS, 60 * DAY_IN_LEDGERS);
    safe
}
