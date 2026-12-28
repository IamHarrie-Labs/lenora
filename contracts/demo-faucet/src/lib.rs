//! Lets a visitor join the test fund: approves them as a holder and gives them
//! shares. It stands in for an issuer's onboarding desk. Testnet only.
#![no_std]

use soroban_sdk::{contract, contractclient, contractimpl, contracttype, Address, Env};
use stellar_tokens::rwa::RWATokenClient;

/// 1,000 shares, at 7 decimals.
pub const SHARES: i128 = 1_000 * 10_000_000;

#[contractclient(name = "RulesClient")]
pub trait Rules {
    fn approve(e: Env, holder: Address, operator: Address);
    fn revoke(e: Env, holder: Address, operator: Address);
}

#[contracttype]
enum Key {
    Rules,
    Fund,
}

#[contract]
pub struct DemoFaucet;

#[contractimpl]
impl DemoFaucet {
    pub fn __constructor(e: &Env, rules: Address, fund: Address) {
        e.storage().instance().set(&Key::Rules, &rules);
        e.storage().instance().set(&Key::Fund, &fund);
    }

    /// Approve `to` as a fund holder without giving them shares.
    pub fn approve(e: &Env, to: Address) {
        let rules: Address = e.storage().instance().get(&Key::Rules).unwrap();
        RulesClient::new(e, &rules).approve(&to, &e.current_contract_address());
    }

    /// Drop your own approval, to see what a loan does when its buyer loses theirs.
    pub fn leave(e: &Env, who: Address) {
        who.require_auth();
        let rules: Address = e.storage().instance().get(&Key::Rules).unwrap();
        RulesClient::new(e, &rules).revoke(&who, &e.current_contract_address());
    }

    /// Have the issuer take back some of your own shares, to see what a loan does
    /// when its pledged shares are gone.
    pub fn remove_shares(e: &Env, who: Address, amount: i128) {
        who.require_auth();
        let fund: Address = e.storage().instance().get(&Key::Fund).unwrap();
        RWATokenClient::new(e, &fund).burn(&who, &amount, &e.current_contract_address());
    }

    /// Approve `to` and give them 1,000 test shares.
    pub fn join(e: &Env, to: Address) {
        Self::approve(e, to.clone());
        let fund: Address = e.storage().instance().get(&Key::Fund).unwrap();
        RWATokenClient::new(e, &fund).mint(&to, &SHARES, &e.current_contract_address());
    }
}
