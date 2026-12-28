//! One borrower's safe. It holds the shares they pledged and nobody else's.
//!
//! Only the contract that opened the safe can move anything out of it. That
//! contract is `safes`, which does so when a loan is repaid or runs out.
#![no_std]

use soroban_sdk::{contract, contractimpl, contracttype, token::TokenClient, Address, Env};

#[contracttype]
enum Key {
    Keeper,
    Asset,
}

#[contract]
pub struct Safe;

#[contractimpl]
impl Safe {
    pub fn __constructor(e: &Env, keeper: Address, asset: Address) {
        e.storage().instance().set(&Key::Keeper, &keeper);
        e.storage().instance().set(&Key::Asset, &asset);
    }

    /// Move shares out. Only the keeper can.
    pub fn send(e: &Env, to: Address, amount: i128) {
        let keeper: Address = e.storage().instance().get(&Key::Keeper).unwrap();
        keeper.require_auth();
        let asset: Address = e.storage().instance().get(&Key::Asset).unwrap();
        TokenClient::new(e, &asset).transfer(&e.current_contract_address(), &to, &amount);
    }
}
