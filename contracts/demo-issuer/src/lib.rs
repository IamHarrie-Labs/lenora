//! Stands in for the company behind a test copy of a real fund. It hands out
//! shares to anyone, and takes back only your own. Testnet only.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, token::StellarAssetClient, Address, Env,
};

/// 1,000 shares, at 7 decimals.
pub const SHARES: i128 = 1_000 * 10_000_000;

#[contractclient(name = "SafesClient")]
pub trait Safes {
    fn safe_of(e: Env, holder: Address) -> Address;
}

#[contracttype]
enum Key {
    Asset,
    Safes,
}

#[contract]
pub struct DemoIssuer;

#[contractimpl]
impl DemoIssuer {
    pub fn __constructor(e: &Env, asset: Address, safes: Address) {
        e.storage().instance().set(&Key::Asset, &asset);
        e.storage().instance().set(&Key::Safes, &safes);
    }

    /// Give `to` 1,000 shares.
    pub fn give(e: &Env, to: Address) {
        asset(e).mint(&to, &SHARES);
    }

    /// Take back shares that `who` pledged, to see what a loan does without them.
    pub fn take_back(e: &Env, who: Address, amount: i128) {
        who.require_auth();
        let safes: Address = e.storage().instance().get(&Key::Safes).unwrap();
        asset(e).clawback(&SafesClient::new(e, &safes).safe_of(&who), &amount);
    }
}

fn asset(e: &Env) -> StellarAssetClient<'_> {
    StellarAssetClient::new(e, &e.storage().instance().get::<_, Address>(&Key::Asset).unwrap())
}
