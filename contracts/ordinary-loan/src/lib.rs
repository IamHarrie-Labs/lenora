//! An ordinary collateral loan, to compare with Lenora. Not part of Lenora.
//!
//! The borrower's shares move into this contract. Repaid, they go back. After
//! the deadline, they go to the lender. That last step fails when the shares
//! belong to a regulated fund and the issuer hasn't approved the lender.
//!
//! It is kinder than Lenora in one way: a borrower may still repay late, until
//! the lender has claimed the shares.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token::TokenClient,
    Address, Env,
};

#[cfg(test)]
mod test;

const DAY_IN_LEDGERS: u32 = 17_280;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum LoanError {
    BadTerms = 1,
    NotFound = 2,
    AlreadyTaken = 3,
    NotTaken = 4,
    DeadlineNotReached = 5,
}

/// The lender, and their own running count.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Id {
    pub owner: Address,
    pub n: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Loan {
    pub shares: i128,
    pub principal: i128,
    pub due: i128,
    pub term_secs: u64,
    /// None until someone takes the loan.
    pub borrower: Option<Address>,
    pub deadline: u64,
}

#[contracttype]
enum Key {
    Fund,
    Cash,
    Opened(Address),
    Loan(Id),
}

#[contract]
pub struct OrdinaryLoan;

#[contractimpl]
impl OrdinaryLoan {
    pub fn __constructor(e: &Env, fund: Address, cash: Address) {
        e.storage().instance().set(&Key::Fund, &fund);
        e.storage().instance().set(&Key::Cash, &cash);
    }

    /// Lock `principal` for anyone who puts up `shares` and will owe `due`.
    pub fn lend(
        e: &Env,
        lender: Address,
        shares: i128,
        principal: i128,
        due: i128,
        term_secs: u64,
    ) -> Id {
        lender.require_auth();
        if shares <= 0 || principal <= 0 || due < principal {
            panic_with_error!(e, LoanError::BadTerms);
        }
        let key = Key::Opened(lender.clone());
        let n = e.storage().persistent().get(&key).unwrap_or(0u32) + 1;
        put(e, &key, &n);
        let id = Id { owner: lender.clone(), n };
        let loan = Loan { shares, principal, due, term_secs, borrower: None, deadline: 0 };
        put(e, &Key::Loan(id.clone()), &loan);
        token(e, &Key::Cash).transfer(&lender, e.current_contract_address(), &principal);
        e.storage().instance().extend_ttl(59 * DAY_IN_LEDGERS, 60 * DAY_IN_LEDGERS);
        id
    }

    /// Hand over the shares and receive the cash.
    pub fn borrow(e: &Env, borrower: Address, id: Id) {
        borrower.require_auth();
        let mut loan = Self::loan(e, id.clone());
        if loan.borrower.is_some() {
            panic_with_error!(e, LoanError::AlreadyTaken);
        }
        loan.borrower = Some(borrower.clone());
        loan.deadline = e.ledger().timestamp() + loan.term_secs;
        put(e, &Key::Loan(id), &loan);
        let here = e.current_contract_address();
        token(e, &Key::Fund).transfer(&borrower, &here, &loan.shares);
        token(e, &Key::Cash).transfer(&here, &borrower, &loan.principal);
    }

    /// Pay the lender and take the shares back. Late is fine if nobody claimed.
    pub fn repay(e: &Env, id: Id) {
        let (loan, borrower) = taken(e, &id);
        borrower.require_auth();
        e.storage().persistent().remove(&Key::Loan(id.clone()));
        token(e, &Key::Cash).transfer(&borrower, &id.owner, &loan.due);
        token(e, &Key::Fund).transfer(&e.current_contract_address(), &borrower, &loan.shares);
    }

    /// After the deadline, send the shares to the lender. Anyone can call this.
    pub fn claim(e: &Env, id: Id) {
        let (loan, _) = taken(e, &id);
        if e.ledger().timestamp() < loan.deadline {
            panic_with_error!(e, LoanError::DeadlineNotReached);
        }
        e.storage().persistent().remove(&Key::Loan(id.clone()));
        token(e, &Key::Fund).transfer(&e.current_contract_address(), &id.owner, &loan.shares);
    }

    pub fn loan(e: &Env, id: Id) -> Loan {
        e.storage()
            .persistent()
            .get(&Key::Loan(id))
            .unwrap_or_else(|| panic_with_error!(e, LoanError::NotFound))
    }
}

fn taken(e: &Env, id: &Id) -> (Loan, Address) {
    let loan = OrdinaryLoan::loan(e, id.clone());
    match loan.borrower.clone() {
        Some(borrower) => (loan, borrower),
        None => panic_with_error!(e, LoanError::NotTaken),
    }
}

fn token<'a>(e: &Env, which: &Key) -> TokenClient<'a> {
    let address: Address = e.storage().instance().get(which).unwrap();
    TokenClient::new(e, &address)
}

fn put<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(e: &Env, key: &Key, value: &T) {
    e.storage().persistent().set(key, value);
    e.storage().persistent().extend_ttl(key, 59 * DAY_IN_LEDGERS, 60 * DAY_IN_LEDGERS);
}
