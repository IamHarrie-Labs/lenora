//! Stand-in for a fund issuer's holder checks.
//!
//! A real issuer would plug in its own identity and compliance contracts. This
//! one keeps a plain list of approved holders and answers the calls that
//! OpenZeppelin's regulated token makes on every movement of shares.
#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, symbol_short, Address, Env, Symbol, Vec,
};
use stellar_access::access_control::{self, AccessControl};
use stellar_macros::only_role;
use stellar_tokens::rwa::{
    compliance::{AccountSnapshot, TransferKind},
    RWAError,
};

const APPROVER: Symbol = symbol_short!("approver");
const DAY_IN_LEDGERS: u32 = 17_280;

#[contracttype]
enum Key {
    Approved(Address),
}

#[contract]
pub struct IssuerRules;

#[contractimpl]
impl IssuerRules {
    pub fn __constructor(e: &Env, admin: Address) {
        access_control::set_admin(e, &admin);
        access_control::grant_role_no_auth(e, &admin, &APPROVER, &admin);
    }

    #[only_role(operator, "approver")]
    pub fn approve(e: &Env, holder: Address, operator: Address) {
        let key = Key::Approved(holder);
        e.storage().persistent().set(&key, &true);
        e.storage().persistent().extend_ttl(&key, 29 * DAY_IN_LEDGERS, 30 * DAY_IN_LEDGERS);
    }

    #[only_role(operator, "approver")]
    pub fn revoke(e: &Env, holder: Address, operator: Address) {
        e.storage().persistent().remove(&Key::Approved(holder));
    }

    pub fn is_approved(e: &Env, holder: Address) -> bool {
        e.storage().persistent().has(&Key::Approved(holder))
    }

    // ---- Called by the fund token ----

    pub fn verify_identity(e: &Env, account: Address) {
        if !Self::is_approved(e, account) {
            panic_with_error!(e, RWAError::IdentityVerificationFailed);
        }
    }

    pub fn recovery_target(_e: &Env, _old_account: Address) -> Option<Address> {
        None
    }

    pub fn transferred(
        _e: &Env,
        _from: AccountSnapshot,
        _to: AccountSnapshot,
        _amount: i128,
        _kind: TransferKind,
        _token: Address,
    ) {
    }

    pub fn created(_e: &Env, _to: AccountSnapshot, _amount: i128, _token: Address) {}

    pub fn destroyed(_e: &Env, _from: AccountSnapshot, _amount: i128, _token: Address) {}
}

#[contractimpl(contracttrait)]
impl AccessControl for IssuerRules {}
