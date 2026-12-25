//! A regulated fund share, built on OpenZeppelin's RWA token.
//!
//! The addition is a second, much weaker operator role called `lien`. The
//! issuer keeps every power it normally has under `manager`. A lending contract
//! gets `lien`, which can only:
//!
//! * lock shares when the holder signs for that exact amount,
//! * unlock shares it locked, and
//! * move shares it locked.
//!
//! The token keeps its own record of what each holder signed for, so a faulty or
//! malicious lending contract still can't touch any other share. It can't mint,
//! burn, freeze a wallet or change the rules.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, Address,
    Env, MuxedAddress, String, Symbol, Vec,
};
use stellar_access::access_control::{self, AccessControl};
use stellar_contract_utils::pausable::{self, Pausable};
use stellar_macros::{only_admin, only_role};
use stellar_tokens::{
    fungible::{
        total_supply::{FungibleTotalSupply, TotalSupply},
        Base, Compose, FungibleToken,
    },
    rwa::{RWAToken, RWA},
};

#[cfg(test)]
mod test;

pub const MANAGER: Symbol = symbol_short!("manager");
pub const LIEN: Symbol = symbol_short!("lien");
const DAY_IN_LEDGERS: u32 = 17_280;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum FundError {
    /// The lending contract asked for more than the holder signed for.
    ExceedsPledge = 1,
    AmountNotPositive = 2,
}

#[contracttype]
enum Key {
    /// Shares that a holder signed over to one lending contract.
    Pledged(Address, Address),
}

#[contract]
pub struct FundToken;

#[contractimpl]
impl FundToken {
    pub fn __constructor(
        e: &Env,
        name: String,
        symbol: String,
        admin: Address,
        compliance: Address,
        identity_verifier: Address,
    ) {
        Base::set_metadata(e, 7, name, symbol);
        access_control::set_admin(e, &admin);
        access_control::grant_role_no_auth(e, &admin, &MANAGER, &admin);
        RWA::set_compliance(e, &compliance);
        RWA::set_identity_verifier(e, &identity_verifier);
    }

    /// Shares that `holder` signed over to `lender` and that are still pledged.
    pub fn pledged(e: &Env, holder: Address, lender: Address) -> i128 {
        e.storage().persistent().get(&Key::Pledged(holder, lender)).unwrap_or(0)
    }
}

/// Authorises `operator`. Returns true if it only holds the weak `lien` role.
fn is_lien_only(e: &Env, operator: &Address) -> bool {
    operator.require_auth();
    if access_control::has_role(e, operator, &MANAGER).is_some() {
        return false;
    }
    access_control::ensure_role(e, &LIEN, operator);
    true
}

fn add_pledge(e: &Env, holder: &Address, lender: &Address, change: i128) {
    let key = Key::Pledged(holder.clone(), lender.clone());
    let pledged: i128 = e.storage().persistent().get(&key).unwrap_or(0);
    let next = pledged + change;
    if next < 0 {
        panic_with_error!(e, FundError::ExceedsPledge);
    }
    e.storage().persistent().set(&key, &next);
    e.storage().persistent().extend_ttl(&key, 59 * DAY_IN_LEDGERS, 60 * DAY_IN_LEDGERS);
}

fn require_positive(e: &Env, amount: i128) {
    if amount <= 0 {
        panic_with_error!(e, FundError::AmountNotPositive);
    }
}

#[contractimpl(contracttrait)]
impl Pausable for FundToken {
    #[only_admin]
    fn pause(e: &Env, _caller: Address) {
        pausable::pause(e);
    }

    #[only_admin]
    fn unpause(e: &Env, _caller: Address) {
        pausable::unpause(e);
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for FundToken {
    type ContractType = Compose<(RWA, TotalSupply)>;
}

#[contractimpl(contracttrait)]
impl FungibleTotalSupply for FundToken {}

#[contractimpl(contracttrait)]
impl RWAToken for FundToken {
    fn freeze_partial_tokens(e: &Env, user_address: Address, amount: i128, operator: Address) {
        if is_lien_only(e, &operator) {
            require_positive(e, amount);
            user_address.require_auth();
            add_pledge(e, &user_address, &operator, amount);
        }
        RWA::freeze_partial_tokens(e, &user_address, amount);
    }

    fn unfreeze_partial_tokens(e: &Env, user_address: Address, amount: i128, operator: Address) {
        if is_lien_only(e, &operator) {
            require_positive(e, amount);
            add_pledge(e, &user_address, &operator, -amount);
        }
        RWA::unfreeze_partial_tokens(e, &user_address, amount);
    }

    fn forced_transfer(e: &Env, from: Address, to: Address, amount: i128, operator: Address) {
        if is_lien_only(e, &operator) {
            require_positive(e, amount);
            add_pledge(e, &from, &operator, -amount);
            // The library spends unlocked shares first and would leave the
            // pledged ones locked, so unlock the pledged ones before moving.
            let unlock = amount.min(RWA::get_frozen_tokens(e, &from));
            RWA::unfreeze_partial_tokens(e, &from, unlock);
        }
        RWA::forced_transfer(e, &from, &to, amount);
    }

    #[only_role(operator, "manager")]
    fn mint(e: &Env, to: Address, amount: i128, operator: Address) {
        <Self as FungibleToken>::ContractType::mint(e, &to, amount);
    }

    #[only_role(operator, "manager")]
    fn burn(e: &Env, user_address: Address, amount: i128, operator: Address) {
        RWA::burn(e, &user_address, amount);
    }

    #[only_role(operator, "manager")]
    fn recover_balance(
        e: &Env,
        old_account: Address,
        new_account: Address,
        operator: Address,
    ) -> bool {
        RWA::recover_balance(e, &old_account, &new_account)
    }

    #[only_role(operator, "manager")]
    fn set_address_frozen(e: &Env, user_address: Address, freeze: bool, operator: Address) {
        RWA::set_address_frozen(e, &user_address, freeze);
    }

    #[only_role(operator, "manager")]
    fn batch_forced_transfer(
        e: &Env,
        from_list: Vec<Address>,
        to_list: Vec<Address>,
        amounts: Vec<i128>,
        operator: Address,
    ) {
        RWA::batch_forced_transfer(e, &from_list, &to_list, &amounts);
    }

    #[only_role(operator, "manager")]
    fn batch_mint(e: &Env, to_list: Vec<Address>, amounts: Vec<i128>, operator: Address) {
        <Self as FungibleToken>::ContractType::batch_mint(e, &to_list, &amounts);
    }

    #[only_role(operator, "manager")]
    fn batch_burn(e: &Env, user_addresses: Vec<Address>, amounts: Vec<i128>, operator: Address) {
        RWA::batch_burn(e, &user_addresses, &amounts);
    }

    #[only_role(operator, "manager")]
    fn batch_set_address_frozen(
        e: &Env,
        user_addresses: Vec<Address>,
        freeze_list: Vec<bool>,
        operator: Address,
    ) {
        RWA::batch_set_address_frozen(e, &user_addresses, &freeze_list);
    }

    #[only_role(operator, "manager")]
    fn batch_freeze_partial_tokens(
        e: &Env,
        user_addresses: Vec<Address>,
        amounts: Vec<i128>,
        operator: Address,
    ) {
        RWA::batch_freeze_partial_tokens(e, &user_addresses, &amounts);
    }

    #[only_role(operator, "manager")]
    fn batch_unfreeze_partial_tokens(
        e: &Env,
        user_addresses: Vec<Address>,
        amounts: Vec<i128>,
        operator: Address,
    ) {
        RWA::batch_unfreeze_partial_tokens(e, &user_addresses, &amounts);
    }

    #[only_role(operator, "manager")]
    fn set_compliance(e: &Env, compliance: Address, operator: Address) {
        RWA::set_compliance(e, &compliance);
    }

    #[only_role(operator, "manager")]
    fn set_identity_verifier(e: &Env, identity_verifier: Address, operator: Address) {
        RWA::set_identity_verifier(e, &identity_verifier);
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for FundToken {}
