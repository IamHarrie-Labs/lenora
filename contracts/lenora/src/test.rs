extern crate std;

use fund_token::{FundToken, FundTokenClient, LIEN, MANAGER};
use issuer_rules::{IssuerRules, IssuerRulesClient};
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, Ledger, MockAuth, MockAuthInvoke},
    Address, Env, IntoVal, String,
};
use test_dollar::{TestDollar, TestDollarClient};

use crate::{Id, Lenora, LenoraClient, LenoraError, Status};

const ONE: i128 = 10_000_000;
const TERM: u64 = 3_600;

struct World {
    e: Env,
    issuer: Address,
    lender: Address,
    buyer: Address,
    borrower: Address,
    rules: IssuerRulesClient<'static>,
    fund: FundTokenClient<'static>,
    cash: TestDollarClient<'static>,
    lenora: LenoraClient<'static>,
}

/// The borrower holds 150 shares and 100 dollars. The lender offers 1,000
/// dollars at 1%. The buyer bids 0.98 per share with 1,000 dollars at 0.5%.
/// The lender is never approved by the issuer.
fn world() -> World {
    let e = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false });
    e.mock_all_auths();
    e.ledger().set_timestamp(1_000_000);
    let [issuer, lender, buyer, borrower] = [(); 4].map(|_| Address::generate(&e));

    let rules = IssuerRulesClient::new(&e, &e.register(IssuerRules, (&issuer,)));
    let fund_id = e.register(
        FundToken,
        (
            String::from_str(&e, "Test Fund"),
            String::from_str(&e, "tFUND"),
            &issuer,
            &rules.address,
            &rules.address,
        ),
    );
    let fund = FundTokenClient::new(&e, &fund_id);
    let cash = TestDollarClient::new(&e, &e.register(TestDollar, ()));
    let lenora = LenoraClient::new(&e, &e.register(Lenora, (&fund_id, &cash.address)));

    fund.grant_role(&lenora.address, &LIEN, &issuer);
    rules.approve(&buyer, &issuer);
    rules.approve(&borrower, &issuer);
    fund.mint(&borrower, &(150 * ONE), &issuer);
    cash.drip(&borrower, &(100 * ONE));
    cash.drip(&lender, &(1_000 * ONE));
    cash.drip(&buyer, &(1_000 * ONE));
    World { e, issuer, lender, buyer, borrower, rules, fund, cash, lenora }
}

impl World {
    fn post(&self) -> (Id, Id) {
        (
            self.lenora.post_offer(&self.lender, &(1_000 * ONE), &100, &TERM),
            self.lenora.post_bid(&self.buyer, &(1_000 * ONE), &(98 * ONE / 100), &50),
        )
    }

    /// 100 shares for 90 dollars: 90.9 owed, 98 covered, 0.49 fee.
    fn open(&self) -> Id {
        let (offer, bid) = self.post();
        self.lenora.borrow(&self.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE))
    }

    fn pass_deadline(&self) {
        self.e.ledger().with_mut(|l| l.timestamp += TERM);
    }

    fn shares(&self, who: &Address) -> i128 {
        self.fund.balance(who)
    }
}

macro_rules! assert_fails {
    ($call:expr, $err:ident) => {
        assert_eq!($call.err().unwrap().unwrap(), LenoraError::$err.into())
    };
}

// ---- The two endings ----

#[test]
fn borrowing_locks_shares_in_the_borrowers_own_wallet() {
    let w = world();
    let id = w.open();
    assert_eq!(w.shares(&w.borrower), 150 * ONE);
    assert_eq!(w.shares(&w.lenora.address), 0);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 100 * ONE);
    assert_eq!(w.cash.balance(&w.borrower), 100 * ONE + 90 * ONE - 49 * ONE / 100);
    assert_eq!(w.lenora.credit(&w.buyer), 49 * ONE / 100);
    let loan = w.lenora.loan(&id);
    assert_eq!((loan.due, loan.cover), (909 * ONE / 10, 98 * ONE));
}

#[test]
fn locked_shares_cannot_move_but_free_ones_can() {
    let w = world();
    w.open();
    assert!(w.fund.try_transfer(&w.borrower, &w.buyer, &(50 * ONE + 1)).is_err());
    w.fund.transfer(&w.borrower, &w.buyer, &(50 * ONE));
    assert_eq!(w.shares(&w.borrower), 100 * ONE);
}

#[test]
fn repaying_unlocks_everything_and_pays_everyone() {
    let w = world();
    let id = w.open();
    w.lenora.repay(&id);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
    assert_eq!(w.fund.pledged(&w.borrower, &w.lenora.address), 0);
    assert_eq!(w.lenora.withdraw(&w.lender), 909 * ONE / 10);
    assert_eq!(w.lenora.withdraw(&w.buyer), 98 * ONE + 49 * ONE / 100);
    assert_eq!(w.lenora.loan(&id).status, Status::Repaid);
    w.fund.transfer(&w.borrower, &w.buyer, &(150 * ONE));
}

#[test]
fn default_repays_the_unapproved_lender_from_the_buyers_cash() {
    let w = world();
    let id = w.open();
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.shares(&w.buyer), 100 * ONE);
    assert_eq!(w.lenora.credit(&w.lender), 909 * ONE / 10);
    assert_eq!(w.lenora.credit(&w.borrower), 98 * ONE - 909 * ONE / 10);
    assert_eq!(w.lenora.loan(&id).status, Status::Defaulted);
    assert!(!w.rules.is_approved(&w.lender));
}

// ---- Paying in parts ----

#[test]
fn paying_part_unlocks_the_same_part() {
    let w = world();
    let id = w.open();
    let half = 909 * ONE / 20;
    w.lenora.repay_part(&id, &half);
    let loan = w.lenora.loan(&id);
    assert_eq!((loan.shares, loan.due, loan.paid, loan.cover), (50 * ONE, half, half, 49 * ONE));
    assert_eq!(loan.status, Status::Open);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 50 * ONE);
    assert_eq!(w.fund.pledged(&w.borrower, &w.lenora.address), 50 * ONE);
    // Both are paid their part straight away.
    assert_eq!(w.lenora.withdraw(&w.lender), half);
    assert_eq!(w.lenora.withdraw(&w.buyer), 49 * ONE + 49 * ONE / 100);
    // Unlocked shares are free, and the rest are still pledged.
    w.fund.transfer(&w.borrower, &w.buyer, &(100 * ONE));
    assert!(w.fund.try_transfer(&w.borrower, &w.buyer, &1).is_err());

    w.lenora.repay(&id);
    assert_eq!(w.lenora.loan(&id).status, Status::Repaid);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
    assert_eq!(w.lenora.withdraw(&w.lender), half);
    assert_eq!(w.lenora.withdraw(&w.buyer), 49 * ONE);
    assert_eq!(w.cash.balance(&w.lenora.address), 910 * ONE + 902 * ONE);
}

#[test]
fn missing_the_deadline_after_paying_part_costs_only_the_rest() {
    let w = world();
    let id = w.open();
    let half = 909 * ONE / 20;
    w.lenora.repay_part(&id, &half);
    w.pass_deadline();
    assert_fails!(w.lenora.try_repay_part(&id, &ONE), DeadlinePassed);
    w.lenora.settle(&id);
    assert_eq!(w.shares(&w.buyer), 50 * ONE);
    assert_eq!(w.shares(&w.borrower), 100 * ONE);
    assert_eq!(w.lenora.credit(&w.lender), 2 * half);
    assert_eq!(w.lenora.credit(&w.borrower), 49 * ONE - half);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
    assert_fails!(w.lenora.try_repay_part(&id, &ONE), LoanNotOpen);
}

/// Odd prices and tiny payments, where rounding could leave the lender short.
#[test]
fn what_is_left_is_always_covered() {
    let w = world();
    w.fund.mint(&w.borrower, &(1_000 * ONE), &w.issuer);
    w.cash.drip(&w.borrower, &(1_000 * ONE));
    let offer = w.lenora.post_offer(&w.lender, &(1_000 * ONE), &137, &TERM);
    let mut state = 7u64;
    let mut next = |n: i128| {
        state = state.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963);
        (state >> 33) as i128 % n
    };
    for _ in 0..60 {
        // From fractions of a cent to several dollars a share.
        let price = 1 + next(5 * ONE);
        let shares = 1_000 + next(ONE);
        let worth = shares * price / ONE;
        if worth < 10 {
            continue;
        }
        w.cash.drip(&w.buyer, &worth);
        let bid = w.lenora.post_bid(&w.buyer, &worth, &price, &0);
        // Within a unit or two of all this price can cover, so a mistake has no room to hide.
        let most = worth * 10_000 / 10_137 - 1;
        let id = w.lenora.borrow(&w.borrower, &offer, &bid, &shares, &most);
        let whole = w.lenora.loan(&id).due;
        for _ in 0..8 {
            let before = w.lenora.loan(&id);
            if before.due < 2 {
                break;
            }
            let up_to = 1 + next(before.due - 1);
            let amount = 1 + next(up_to);
            w.lenora.repay_part(&id, &amount);
            let loan = w.lenora.loan(&id);
            assert!(loan.cover >= loan.due && loan.cover <= before.cover, "{loan:?}");
            assert!(loan.shares > 0 && loan.shares <= before.shares, "{loan:?}");
            assert_eq!(loan.paid + loan.due, whole);
            assert_eq!(w.fund.get_frozen_tokens(&w.borrower), loan.shares);
        }
        w.lenora.repay(&id);
        assert_eq!(w.lenora.locked(&w.borrower), 0);
    }
}

#[test]
fn paying_part_of_one_loan_never_unlocks_another() {
    let w = world();
    let (offer, bid) = w.post();
    let a = w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    let b = w.lenora.borrow(&w.borrower, &offer, &bid, &(50 * ONE), &(40 * ONE));
    // The issuer unlocks some, so the locks no longer cover both loans.
    w.fund.unfreeze_partial_tokens(&w.borrower, &(60 * ONE), &w.issuer);
    w.lenora.repay_part(&a, &(909 * ONE / 20));
    // Loan `a` needs 50 and loan `b` needs 50, but only 90 were left. None go.
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 90 * ONE);
    assert_eq!(w.lenora.locked(&w.borrower), 100 * ONE);
    assert_eq!(w.lenora.loan(&b).shares, 50 * ONE);
}

#[test]
fn a_part_must_be_a_part() {
    let w = world();
    let id = w.open();
    let due = w.lenora.loan(&id).due;
    for bad in [0, -ONE] {
        assert_fails!(w.lenora.try_repay_part(&id, &bad), AmountNotPositive);
    }
    for whole in [due, due + 1, i128::MAX] {
        assert_fails!(w.lenora.try_repay_part(&id, &whole), NotAPart);
    }
    w.e.set_auths(&[]);
    assert!(w.lenora.try_repay_part(&id, &ONE).is_err());
}

/// The fund can refuse to unlock. Then no money moves, and paying in full still works.
#[test]
fn a_part_payment_that_unlocks_nothing_is_refused() {
    let w = world();
    let id = w.open();
    let before = (w.lenora.loan(&id), w.cash.balance(&w.borrower), w.lenora.credit(&w.buyer));
    w.fund.revoke_role(&w.lenora.address, &LIEN, &w.issuer);
    assert_fails!(w.lenora.try_repay_part(&id, &(40 * ONE)), StillLocked);
    let after = (w.lenora.loan(&id), w.cash.balance(&w.borrower), w.lenora.credit(&w.buyer));
    assert_eq!(before, after);
    assert_eq!(w.lenora.credit(&w.lender), 0);
    w.lenora.repay(&id);
    assert_eq!(w.lenora.credit(&w.lender), 909 * ONE / 10);
}

// ---- The clock decides, and nothing else ----

#[test]
fn deadline_is_exact() {
    let w = world();
    let id = w.open();
    w.e.ledger().with_mut(|l| l.timestamp += TERM - 1);
    assert_fails!(w.lenora.try_settle(&id), DeadlineNotReached);
    w.e.ledger().with_mut(|l| l.timestamp += 1);
    assert_fails!(w.lenora.try_repay(&id), DeadlinePassed);
    w.lenora.settle(&id);
}

#[test]
fn a_loan_closes_only_once() {
    let w = world();
    let id = w.open();
    w.lenora.repay(&id);
    w.pass_deadline();
    assert_fails!(w.lenora.try_repay(&id), LoanNotOpen);
    assert_fails!(w.lenora.try_settle(&id), LoanNotOpen);
    assert_fails!(w.lenora.try_deliver(&id), NothingToDeliver);
}

// ---- Risks found while planning ----

#[test]
fn default_leaves_unpledged_shares_free() {
    let w = world();
    let id = w.open();
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.shares(&w.borrower), 50 * ONE);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
    w.fund.transfer(&w.borrower, &w.buyer, &(50 * ONE));
}

/// With the `manager` role our token behaves exactly like OpenZeppelin's, which
/// spends unlocked shares first.
#[test]
fn default_leaves_unpledged_shares_free_on_an_unmodified_token() {
    let w = world();
    w.fund.grant_role(&w.lenora.address, &MANAGER, &w.issuer);
    let id = w.open();
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.shares(&w.borrower), 50 * ONE);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
}

#[test]
fn one_loan_ending_never_unlocks_another() {
    let w = world();
    let (offer, bid) = w.post();
    let a = w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    let b = w.lenora.borrow(&w.borrower, &offer, &bid, &(50 * ONE), &(40 * ONE));
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 150 * ONE);
    w.lenora.repay(&a);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 50 * ONE);
    w.pass_deadline();
    w.lenora.settle(&b);
    assert_eq!(w.shares(&w.buyer), 50 * ONE);
    assert_eq!(w.lenora.locked(&w.borrower), 0);
}

#[test]
fn shares_cannot_be_pledged_twice() {
    let w = world();
    let (offer, bid) = w.post();
    w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    assert!(w.lenora.try_borrow(&w.borrower, &offer, &bid, &(51 * ONE), &(40 * ONE)).is_err());
}

#[test]
fn buyer_losing_approval_does_not_hurt_the_lender() {
    let w = world();
    let id = w.open();
    w.rules.revoke(&w.buyer, &w.issuer);
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.lenora.withdraw(&w.lender), 909 * ONE / 10);
    assert_eq!(w.lenora.loan(&id).status, Status::AwaitingDelivery);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 100 * ONE);
    assert!(w.lenora.try_deliver(&id).is_err());

    w.rules.approve(&w.buyer, &w.issuer);
    w.lenora.deliver(&id);
    assert_eq!(w.shares(&w.buyer), 100 * ONE);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
    assert_eq!(w.lenora.loan(&id).status, Status::Defaulted);
    assert_eq!(w.lenora.locked(&w.borrower), 0);
}

#[test]
fn issuer_unlocking_shares_is_visible_and_does_not_block_repayment() {
    let w = world();
    let id = w.open();
    assert!(w.lenora.lock_intact(&w.borrower));
    w.fund.unfreeze_partial_tokens(&w.borrower, &(30 * ONE), &w.issuer);
    assert!(!w.lenora.lock_intact(&w.borrower));
    w.lenora.repay(&id);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
    assert!(w.lenora.lock_intact(&w.borrower));
}

#[test]
fn losing_the_issuers_permission_does_not_block_repayment() {
    let w = world();
    let id = w.open();
    w.fund.revoke_role(&w.lenora.address, &LIEN, &w.issuer);
    w.lenora.repay(&id);
    assert_eq!(w.lenora.withdraw(&w.lender), 909 * ONE / 10);
    assert_eq!(w.lenora.withdraw(&w.buyer), 98 * ONE + 49 * ONE / 100);

    // Repaid for good: the clock can't turn this into a default.
    w.pass_deadline();
    assert_fails!(w.lenora.try_settle(&id), LoanNotOpen);
    assert_eq!(w.lenora.loan(&id).status, Status::AwaitingUnlock);
    assert_fails!(w.lenora.try_unlock(&id), StillLocked);

    w.fund.grant_role(&w.lenora.address, &LIEN, &w.issuer);
    w.lenora.unlock(&id);
    assert_eq!(w.lenora.loan(&id).status, Status::Repaid);
    assert_eq!(w.fund.get_frozen_tokens(&w.borrower), 0);
    assert_eq!(w.lenora.locked(&w.borrower), 0);
    assert_fails!(w.lenora.try_unlock(&id), NothingToUnlock);
}

#[test]
fn shares_removed_while_waiting_do_not_strand_the_rest() {
    let w = world();
    let id = w.open();
    w.rules.revoke(&w.buyer, &w.issuer);
    w.pass_deadline();
    w.lenora.settle(&id);
    w.fund.burn(&w.borrower, &(90 * ONE), &w.issuer);
    w.rules.approve(&w.buyer, &w.issuer);

    // The buyer paid for 100, so only they may accept 60.
    w.e.set_auths(&[]);
    assert!(w.lenora.try_deliver(&id).is_err());
    w.e.mock_all_auths();
    w.lenora.deliver(&id);
    assert_eq!(w.e.auths()[0].0, w.buyer);
    assert_eq!(w.shares(&w.buyer), 60 * ONE);
    assert_eq!(w.lenora.loan(&id).status, Status::Defaulted);
    assert_eq!(w.lenora.locked(&w.borrower), 0);
}

#[test]
fn a_broken_lock_blocks_new_loans() {
    let w = world();
    let (offer, bid) = w.post();
    w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    w.fund.unfreeze_partial_tokens(&w.borrower, &(30 * ONE), &w.issuer);
    assert_fails!(
        w.lenora.try_borrow(&w.borrower, &offer, &bid, &(50 * ONE), &(40 * ONE)),
        LockBroken
    );
}

/// The issuer can remove pledged shares. The buyer carries that, so the lender
/// is still repaid in full.
#[test]
fn the_lender_is_repaid_even_if_the_issuer_removes_shares() {
    // Shares left in the wallet, what the borrower gets, what the buyer gets back.
    for (left, borrower, buyer) in [(95, 22, 49), (40, 0, 71), (0, 0, 71)] {
        let w = world();
        let id = w.open();
        w.fund.burn(&w.borrower, &((150 - left) * ONE), &w.issuer);
        w.pass_deadline();
        w.lenora.settle(&id);
        assert_eq!(w.lenora.credit(&w.lender), 909 * ONE / 10);
        assert_eq!(w.lenora.credit(&w.borrower), borrower * ONE / 10);
        assert_eq!(w.lenora.credit(&w.buyer), buyer * ONE / 10 + 49 * ONE / 100);
        assert_eq!(w.shares(&w.buyer), left * ONE);
        assert_eq!(w.lenora.loan(&id).status, Status::Defaulted);
        assert_eq!(w.lenora.locked(&w.borrower), 0);
    }
}

/// Even an issuer that breaks its own fund can't stop a loan from closing.
#[test]
fn the_lender_is_repaid_even_if_the_fund_stops_working() {
    let ways: [&dyn Fn(&World); 5] = [
        &|w| w.fund.pause(&w.issuer),
        &|w| w.fund.set_compliance(&nowhere_in(w), &w.issuer),
        &|w| w.fund.set_identity_verifier(&nowhere_in(w), &w.issuer),
        &|w| w.fund.set_address_frozen(&w.buyer, &true, &w.issuer),
        &|w| w.fund.revoke_role(&w.lenora.address, &LIEN, &w.issuer),
    ];
    for breaks in ways {
        let w = world();
        let id = w.open();
        breaks(&w);
        w.pass_deadline();
        w.lenora.settle(&id);
        assert_eq!(w.lenora.withdraw(&w.lender), 909 * ONE / 10);
    }
}

fn nowhere_in(w: &World) -> Address {
    Address::generate(&w.e)
}

/// Moving the holder to a new wallet, as an issuer does after a lost key, takes
/// the shares and their lock out of reach. The lender still gets everything.
#[test]
fn the_lender_is_repaid_even_if_the_issuer_moves_the_holder() {
    let w = world();
    let id = w.open();
    let new_wallet = Address::generate(&w.e);
    w.rules.approve(&new_wallet, &w.issuer);
    w.fund.forced_transfer(&w.borrower, &new_wallet, &(150 * ONE), &w.issuer);
    assert!(!w.lenora.lock_intact(&w.borrower));
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.lenora.withdraw(&w.lender), 909 * ONE / 10);
}

#[test]
fn a_paused_fund_still_settles() {
    let w = world();
    let id = w.open();
    w.fund.pause(&w.issuer);
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.shares(&w.buyer), 100 * ONE);
}

// ---- Opening rules ----

#[test]
fn a_loan_must_be_fully_covered() {
    let w = world();
    let (offer, bid) = w.post();
    // 98 of cover allows at most 97.029702 at 1% interest.
    let max = 970_297_029;
    assert_fails!(
        w.lenora.try_borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(max + 1)),
        NotCovered
    );
    w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &max);
}

#[test]
fn an_unapproved_buyer_cannot_back_a_loan() {
    let w = world();
    let (offer, bid) = w.post();
    w.rules.revoke(&w.buyer, &w.issuer);
    assert!(w.lenora.try_borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE)).is_err());
}

#[test]
fn a_failed_borrow_changes_nothing() {
    let w = world();
    let (offer, bid) = w.post();
    let before = (w.lenora.offer(&offer), w.lenora.bid(&bid), w.cash.balance(&w.borrower));
    // More shares than the wallet holds.
    assert!(w.lenora.try_borrow(&w.borrower, &offer, &bid, &(151 * ONE), &(90 * ONE)).is_err());
    let after = (w.lenora.offer(&offer), w.lenora.bid(&bid), w.cash.balance(&w.borrower));
    assert_eq!(before, after);
    assert_eq!(w.lenora.credit(&w.buyer), 0);
}

#[test]
fn bad_input_is_refused() {
    let w = world();
    let (l, b) = (&w.lender, &w.buyer);
    assert_fails!(w.lenora.try_post_offer(l, &0, &100, &TERM), AmountNotPositive);
    assert_fails!(w.lenora.try_post_offer(l, &ONE, &10_001, &TERM), FeeTooHigh);
    assert_fails!(w.lenora.try_post_offer(l, &ONE, &100, &59), TermOutOfRange);
    assert_fails!(w.lenora.try_post_offer(l, &ONE, &100, &2_592_001), TermOutOfRange);
    assert_fails!(w.lenora.try_post_bid(b, &ONE, &0, &50), AmountNotPositive);
    let (offer, bid) = w.post();
    let borrow = |who, shares, cash| w.lenora.try_borrow(who, &offer, &bid, shares, cash);
    assert_fails!(borrow(&w.borrower, &-ONE, &ONE), AmountNotPositive);
    assert_fails!(borrow(&w.borrower, &ONE, &-ONE), AmountNotPositive);
    assert_fails!(borrow(&w.borrower, &ONE, &(1_001 * ONE)), OfferTooSmall);
    assert_fails!(borrow(&w.borrower, &(1_100 * ONE), &ONE), BidTooSmall);
    assert_fails!(borrow(&w.buyer, &ONE, &(ONE / 2)), BorrowerIsBuyer);
    w.fund.set_address_frozen(&w.borrower, &true, &w.issuer);
    assert_fails!(borrow(&w.borrower, &ONE, &(ONE / 2)), WalletFrozen);
    assert_fails!(w.lenora.try_withdraw(l), NothingToWithdraw);
    assert_fails!(w.lenora.try_repay(&Id { owner: w.borrower.clone(), n: 99 }), NotFound);
}

#[test]
fn cancelling_returns_only_unused_cash() {
    let w = world();
    let (offer, bid) = w.post();
    let id = w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    w.lenora.cancel_offer(&offer);
    w.lenora.cancel_bid(&bid);
    assert_eq!(w.cash.balance(&w.lender), 910 * ONE);
    assert_eq!(w.cash.balance(&w.buyer), 902 * ONE);
    assert_fails!(w.lenora.try_cancel_offer(&offer), NotFound);
    w.lenora.repay(&id);
}

#[test]
fn everyone_counts_their_own_loans() {
    let w = world();
    let (offer, bid) = w.post();
    let ids = [1, 2].map(|_| w.lenora.borrow(&w.borrower, &offer, &bid, &ONE, &(ONE / 2)));
    assert_eq!((offer.n, bid.n, ids[0].n, ids[1].n), (1, 1, 1, 2));
    assert_eq!((offer.owner, bid.owner, &ids[0].owner), (w.lender, w.buyer, &w.borrower));
}

// ---- Who must sign ----

#[test]
fn nobody_can_act_for_someone_else() {
    let w = world();
    let (offer, bid) = w.post();
    let id = w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    w.e.set_auths(&[]);
    assert!(w.lenora.try_borrow(&w.borrower, &offer, &bid, &ONE, &(ONE / 2)).is_err());
    assert!(w.lenora.try_repay(&id).is_err());
    assert!(w.lenora.try_cancel_offer(&offer).is_err());
    assert!(w.lenora.try_cancel_bid(&bid).is_err());
    assert!(w.lenora.try_withdraw(&w.buyer).is_err());
    // Settling an overdue loan needs no signature at all.
    w.pass_deadline();
    w.lenora.settle(&id);
}

/// Signing the loan without signing the exact share lock isn't enough.
#[test]
fn the_token_also_wants_the_borrowers_signature_for_the_lock() {
    let w = world();
    let (offer, bid) = w.post();
    let args = (&w.borrower, &offer, &bid, 100 * ONE, 90 * ONE).into_val(&w.e);
    let lock = |amount: i128| MockAuthInvoke {
        contract: &w.fund.address,
        fn_name: "freeze_partial_tokens",
        args: (&w.borrower, amount, &w.lenora.address).into_val(&w.e),
        sub_invokes: &[],
    };
    let try_with = |subs: &[MockAuthInvoke]| {
        w.lenora
            .mock_auths(&[MockAuth {
                address: &w.borrower,
                invoke: &MockAuthInvoke {
                    contract: &w.lenora.address,
                    fn_name: "borrow",
                    args: soroban_sdk::Vec::clone(&args),
                    sub_invokes: subs,
                },
            }])
            .try_borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE))
            .is_ok()
    };
    assert!(!try_with(&[]));
    assert!(!try_with(&[lock(99 * ONE)]));
    assert!(try_with(&[lock(100 * ONE)]));
}

// ---- Cash always adds up ----

#[test]
fn random_histories_never_lose_or_create_cash() {
    let mut seen = [0; 5];
    let mut parts = 0;
    for seed in 1..=240u64 {
        let w = world();
        w.fund.mint(&w.borrower, &(5_000 * ONE), &w.issuer);
        w.cash.drip(&w.borrower, &(5_000 * ONE));
        let (offer, bid) = w.post();
        let mut state = seed;
        let mut next = |n: u64| {
            state =
                state.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963);
            (state >> 33) % n
        };
        let mut loans = std::vec::Vec::new();
        for step in 1..=40 {
            match next(14) {
                0..=1 => {
                    let shares = 1 + next(200 * ONE as u64) as i128;
                    let principal = 1 + next(shares as u64) as i128;
                    if let Ok(Ok(id)) =
                        w.lenora.try_borrow(&w.borrower, &offer, &bid, &shares, &principal)
                    {
                        loans.push(id);
                    }
                }
                3 if !loans.is_empty() => {
                    let _ = w.lenora.try_repay(&loans[next(loans.len() as u64) as usize]);
                }
                12..=13 if !loans.is_empty() => {
                    let id = &loans[next(loans.len() as u64) as usize];
                    let part = 1 + next(w.lenora.loan(id).due as u64) as i128;
                    if let Ok(Ok(())) = w.lenora.try_repay_part(id, &part) {
                        parts += 1;
                    }
                }
                4 | 7 if !loans.is_empty() => {
                    let id = &loans[next(loans.len() as u64) as usize];
                    let _ = w.lenora.try_settle(id);
                }
                8 if !loans.is_empty() => {
                    let id = &loans[next(loans.len() as u64) as usize];
                    let _ = w.lenora.try_deliver(id);
                }
                5 => w.e.ledger().with_mut(|l| l.timestamp += next(2 * TERM)),
                6 if next(2) == 0 => w.rules.revoke(&w.buyer, &w.issuer),
                6 => w.rules.approve(&w.buyer, &w.issuer),
                9 if next(3) == 0 => {
                    let _ = w.fund.try_revoke_role(&w.lenora.address, &LIEN, &w.issuer);
                }
                9 => w.fund.grant_role(&w.lenora.address, &LIEN, &w.issuer),
                2 if !loans.is_empty() => {
                    let _ = w.lenora.try_unlock(&loans[next(loans.len() as u64) as usize]);
                }
                _ => {
                    let who = [&w.lender, &w.buyer, &w.borrower][next(3) as usize];
                    let _ = w.lenora.try_withdraw(who);
                }
            }
            // Reading every record is slow, so check after every eighth step.
            if step % 8 != 0 {
                continue;
            }
            let mut owed = w.lenora.offer(&offer).cash + w.lenora.bid(&bid).cash;
            let mut locked = 0;
            for id in &loans {
                let loan = w.lenora.loan(id);
                if loan.status == Status::Open {
                    assert!(loan.cover >= loan.due);
                    owed += loan.cover;
                }
                if !matches!(loan.status, Status::Repaid | Status::Defaulted) {
                    locked += loan.shares;
                }
            }
            for who in [&w.lender, &w.buyer, &w.borrower] {
                owed += w.lenora.credit(who);
            }
            assert_eq!(w.cash.balance(&w.lenora.address), owed, "seed {seed}");
            assert_eq!(w.fund.get_frozen_tokens(&w.borrower), locked, "seed {seed}");
            assert_eq!(w.lenora.locked(&w.borrower), locked, "seed {seed}");
            assert_eq!(w.fund.pledged(&w.borrower, &w.lenora.address), locked, "seed {seed}");
        }
        for id in &loans {
            seen[w.lenora.loan(id).status as usize] += 1;
        }
    }
    // Every status must have come up.
    assert!(seen.iter().all(|&n| n >= 20), "{seen:?}");
    assert!(parts >= 100, "{parts}");
}

/// The strongest promise Lenora makes. Whatever the issuer does, every loan can
/// be closed once its deadline passes, and the lender gets back every dollar.
#[test]
fn no_issuer_action_can_cost_the_lender_a_dollar() {
    let mut removed = 0;
    let mut parts = 0;
    for seed in 1..=150u64 {
        let w = world();
        w.fund.mint(&w.borrower, &(1_000 * ONE), &w.issuer);
        w.cash.drip(&w.borrower, &(5_000 * ONE));
        let (offer, bid) = w.post();
        let mut state = seed;
        let mut next = |n: u64| {
            state =
                state.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963);
            (state >> 33) % n
        };
        let mut loans = std::vec::Vec::new();
        for _ in 0..30 {
            let part = |of: i128, n: u64| of * n as i128 / 100;
            match next(11) {
                0..=2 => {
                    let shares = 1 + next(150 * ONE as u64) as i128;
                    let principal = 1 + part(shares * 9 / 10, next(100));
                    if let Ok(Ok(id)) =
                        w.lenora.try_borrow(&w.borrower, &offer, &bid, &shares, &principal)
                    {
                        loans.push(id);
                    }
                }
                3 => {
                    let amount = part(w.shares(&w.borrower), next(101));
                    if amount > 0 {
                        w.fund.burn(&w.borrower, &amount, &w.issuer);
                        removed += 1;
                    }
                }
                4 => {
                    let amount = part(w.fund.get_frozen_tokens(&w.borrower), next(101));
                    if amount > 0 {
                        w.fund.unfreeze_partial_tokens(&w.borrower, &amount, &w.issuer);
                    }
                }
                5 => w.fund.set_address_frozen(&w.borrower, &(next(2) == 0), &w.issuer),
                6 if next(2) == 0 => w.rules.revoke(&w.buyer, &w.issuer),
                6 => w.rules.approve(&w.buyer, &w.issuer),
                7 if next(2) == 0 => {
                    let _ = w.fund.try_revoke_role(&w.lenora.address, &LIEN, &w.issuer);
                }
                7 => w.fund.grant_role(&w.lenora.address, &LIEN, &w.issuer),
                8 if !loans.is_empty() => {
                    let _ = w.lenora.try_repay(&loans[next(loans.len() as u64) as usize]);
                }
                9 if !loans.is_empty() => {
                    let id = &loans[next(loans.len() as u64) as usize];
                    let some = part(w.lenora.loan(id).due, next(101));
                    if let Ok(Ok(())) = w.lenora.try_repay_part(id, &some) {
                        parts += 1;
                    }
                }
                _ => w.e.ledger().with_mut(|l| l.timestamp += next(TERM)),
            }
        }
        w.pass_deadline();
        let mut due = 0;
        for id in &loans {
            if w.lenora.loan(id).status == Status::Open {
                w.lenora.settle(id);
            }
            let loan = w.lenora.loan(id);
            due += loan.paid + loan.due;
        }
        assert_eq!(w.lenora.credit(&w.lender), due, "seed {seed}");
        // Nothing is left over and nothing is missing.
        let owed = [&w.lender, &w.buyer, &w.borrower].map(|who| w.lenora.credit(who));
        let resting = w.lenora.offer(&offer).cash + w.lenora.bid(&bid).cash;
        let held = w.cash.balance(&w.lenora.address);
        assert_eq!(held, resting + owed.iter().sum::<i128>(), "seed {seed}");
    }
    assert!(removed >= 100 && parts >= 50, "{removed} {parts}");
}
