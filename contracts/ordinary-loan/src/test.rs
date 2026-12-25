extern crate std;

use fund_token::{FundToken, FundTokenClient};
use issuer_rules::{IssuerRules, IssuerRulesClient};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    Address, Env, String,
};
use test_dollar::{TestDollar, TestDollarClient};

use crate::{Id, LoanError, OrdinaryLoan, OrdinaryLoanClient};

const ONE: i128 = 10_000_000;
const TERM: u64 = 3_600;

struct World {
    e: Env,
    issuer: Address,
    lender: Address,
    borrower: Address,
    rules: IssuerRulesClient<'static>,
    fund: FundTokenClient<'static>,
    cash: TestDollarClient<'static>,
    loans: OrdinaryLoanClient<'static>,
}

/// The issuer approves the borrower and the loan contract, but not the lender.
fn world() -> World {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(1_000_000);
    let [issuer, lender, borrower] = [(); 3].map(|_| Address::generate(&e));
    let rules = IssuerRulesClient::new(&e, &e.register(IssuerRules, (&issuer,)));
    let name = String::from_str(&e, "Test Fund");
    let args = (&name, &name, &issuer, &rules.address, &rules.address);
    let fund = FundTokenClient::new(&e, &e.register(FundToken, args));
    let cash = TestDollarClient::new(&e, &e.register(TestDollar, ()));
    let id = e.register(OrdinaryLoan, (&fund.address, &cash.address));
    let loans = OrdinaryLoanClient::new(&e, &id);
    rules.approve(&borrower, &issuer);
    rules.approve(&loans.address, &issuer);
    fund.mint(&borrower, &(100 * ONE), &issuer);
    cash.drip(&borrower, &(100 * ONE));
    cash.drip(&lender, &(100 * ONE));
    World { e, issuer, lender, borrower, rules, fund, cash, loans }
}

impl World {
    fn open(&self) -> Id {
        let id = self.loans.lend(&self.lender, &(100 * ONE), &(90 * ONE), &(909 * ONE / 10), &TERM);
        self.loans.borrow(&self.borrower, &id);
        id
    }

    fn pass_deadline(&self) {
        self.e.ledger().with_mut(|l| l.timestamp += TERM);
    }
}

#[test]
fn an_unapproved_lender_cannot_collect_a_missed_loan() {
    let w = world();
    let id = w.open();
    w.pass_deadline();
    assert!(w.loans.try_claim(&id).is_err());
    assert_eq!(w.cash.balance(&w.lender), 10 * ONE);
    assert_eq!(w.fund.balance(&w.loans.address), 100 * ONE);

    // Being unapproved is the only obstacle: approve them and it works.
    w.rules.approve(&w.lender, &w.issuer);
    w.loans.claim(&id);
    assert_eq!(w.fund.balance(&w.lender), 100 * ONE);
}

#[test]
fn repaying_works_even_late() {
    let w = world();
    let id = w.open();
    assert_eq!(w.fund.balance(&w.borrower), 0);
    w.pass_deadline();
    w.loans.repay(&id);
    assert_eq!(w.fund.balance(&w.borrower), 100 * ONE);
    assert_eq!(w.cash.balance(&w.lender), 10 * ONE + 909 * ONE / 10);
    assert_eq!(w.cash.balance(&w.loans.address), 0);
}

#[test]
fn it_cannot_even_hold_shares_without_its_own_approval() {
    let w = world();
    w.rules.revoke(&w.loans.address, &w.issuer);
    let id = w.loans.lend(&w.lender, &(100 * ONE), &(90 * ONE), &(90 * ONE), &TERM);
    assert!(w.loans.try_borrow(&w.borrower, &id).is_err());
}

#[test]
fn the_rules_hold() {
    let w = world();
    let id = w.loans.lend(&w.lender, &ONE, &ONE, &ONE, &TERM);
    let fails = |r: LoanError, got| assert_eq!(got, r.into());
    fails(LoanError::NotTaken, w.loans.try_claim(&id).err().unwrap().unwrap());
    w.loans.borrow(&w.borrower, &id);
    fails(LoanError::AlreadyTaken, w.loans.try_borrow(&w.borrower, &id).err().unwrap().unwrap());
    fails(LoanError::DeadlineNotReached, w.loans.try_claim(&id).err().unwrap().unwrap());
    w.loans.repay(&id);
    fails(LoanError::NotFound, w.loans.try_repay(&id).err().unwrap().unwrap());
    let bad = w.loans.try_lend(&w.lender, &ONE, &ONE, &(ONE - 1), &TERM);
    fails(LoanError::BadTerms, bad.err().unwrap().unwrap());
}
