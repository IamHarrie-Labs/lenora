//! A worthless test dollar. Anyone can mint a limited amount per call, which is
//! what makes the demo work without a sign-up. Never use this on mainnet.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, panic_with_error, Address, Env, MuxedAddress, String,
};
use stellar_tokens::fungible::{Base, FungibleToken};

/// 100,000 dollars, at 7 decimals.
pub const MAX_DRIP: i128 = 100_000 * 10_000_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum DollarError {
    DripOutOfRange = 1,
}

#[contract]
pub struct TestDollar;

#[contractimpl]
impl TestDollar {
    pub fn __constructor(e: &Env) {
        Base::set_metadata(
            e,
            7,
            String::from_str(e, "Lenora Test Dollar"),
            String::from_str(e, "tUSD"),
        );
    }

    pub fn drip(e: &Env, to: Address, amount: i128) {
        if amount <= 0 || amount > MAX_DRIP {
            panic_with_error!(e, DollarError::DripOutOfRange);
        }
        Base::mint(e, &to, amount);
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for TestDollar {
    type ContractType = Base;
}
