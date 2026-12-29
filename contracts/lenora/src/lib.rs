//! Lenora: borrow against a tokenized fund that stays in your own wallet.
//!
//! * A lender locks cash in an offer. The lender needs no issuer approval,
//!   because they never receive fund shares.
//! * A buyer the issuer approved locks cash in a bid, at a fixed price per share.
//! * A borrower takes both with one signature. Their shares are locked in their
//!   own wallet and the cash arrives in the same transaction.
//! * Repaid before the deadline, at once or in parts, the shares unlock. Otherwise the buyer gets the
//!   shares and the buyer's cash repays the lender.
//!
//! A loan opens only if the buyer's locked cash covers everything owed, and that
//! cash repays the lender in full even if the issuer has since removed the
//! shares. A default depends only on the clock. There is no price feed.
//!
//! One deployment serves one fund and one cash token.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env,
};
use stellar_tokens::rwa::{IdentityVerifierClient, RWATokenClient};

#[cfg(test)]
mod test;

/// Prices are cash per whole share, scaled by 10^7 like both tokens.
pub const PRICE_SCALE: i128 = 10_000_000;
pub const BPS: i128 = 10_000;
pub const MIN_TERM: u64 = 60;
pub const MAX_TERM: u64 = 30 * 24 * 60 * 60;
const DAY_IN_LEDGERS: u32 = 17_280;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum LenoraError {
    AmountNotPositive = 1,
    FeeTooHigh = 2,
    TermOutOfRange = 3,
    NotFound = 4,
    /// The offer has less cash left than the borrower asked for.
    OfferTooSmall = 5,
    /// The bid has less cash left than these shares would cost.
    BidTooSmall = 6,
    /// The buyer's price for these shares is less than what would be owed.
    NotCovered = 7,
    BorrowerIsBuyer = 8,
    /// The issuer froze the borrower's whole wallet.
    WalletFrozen = 9,
    /// Another loan's lock on this wallet is already broken.
    LockBroken = 10,
    LoanNotOpen = 11,
    DeadlinePassed = 12,
    DeadlineNotReached = 13,
    NothingToDeliver = 14,
    NothingToWithdraw = 15,
    NothingToUnlock = 16,
    /// The fund still refuses to unlock these shares.
    StillLocked = 17,
    /// This would pay the whole loan, which is what `repay` is for.
    NotAPart = 18,
}

/// Names an offer, bid or loan by who opened it and their own running count.
///
/// A single shared counter would make people who act at the same moment collide,
/// because each transaction declares the records it touches in advance.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Id {
    pub owner: Address,
    pub n: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Offer {
    pub lender: Address,
    /// Cash still available to borrow.
    pub cash: i128,
    /// Interest for the whole term, in hundredths of a percent.
    pub interest_bps: u32,
    pub term_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Bid {
    pub buyer: Address,
    /// Cash still available to back loans.
    pub cash: i128,
    /// Cash the buyer will pay per whole share, scaled by 10^7.
    pub price: i128,
    /// Fee on the cash locked for a loan, paid by the borrower when it opens.
    pub fee_bps: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Open = 0,
    Repaid = 1,
    /// Defaulted, and the buyer has the shares.
    Defaulted = 2,
    /// Defaulted and the lender is paid, but the shares couldn't move yet (for
    /// example, the buyer lost issuer approval). They stay locked for the buyer.
    AwaitingDelivery = 3,
    /// Repaid, but the fund wouldn't unlock the shares yet (for example, the
    /// issuer withdrew Lenora's permission). `unlock` tries again.
    AwaitingUnlock = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Loan {
    pub borrower: Address,
    pub lender: Address,
    pub buyer: Address,
    pub shares: i128,
    pub principal: i128,
    /// What is still owed. It starts as principal plus interest.
    pub due: i128,
    /// What `repay_part` has paid so far.
    pub paid: i128,
    /// The buyer's cash locked for this loan.
    pub cover: i128,
    pub price: i128,
    pub deadline: u64,
    pub status: Status,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub fund: Address,
    pub cash: Address,
}

#[contracttype]
enum Key {
    Config,
    /// How many offers, bids and loans someone has opened.
    Opened(Address),
    Offer(Id),
    Bid(Id),
    Loan(Id),
    /// Shares locked across all of a borrower's unfinished loans.
    Locked(Address),
    /// Cash owed to someone, waiting for them to withdraw.
    Credit(Address),
}

#[contractevent]
pub struct OfferPosted {
    #[topic]
    pub id: Id,
    pub cash: i128,
}

#[contractevent]
pub struct BidPosted {
    #[topic]
    pub id: Id,
    pub cash: i128,
    pub price: i128,
}

#[contractevent]
pub struct LoanOpened {
    #[topic]
    pub id: Id,
    pub shares: i128,
    pub principal: i128,
    pub due: i128,
    pub deadline: u64,
}

#[contractevent]
pub struct LoanPartRepaid {
    #[topic]
    pub id: Id,
    pub paid: i128,
    /// Shares this payment unlocked.
    pub shares: i128,
    /// What is still owed.
    pub due: i128,
}

#[contractevent]
pub struct LoanRepaid {
    #[topic]
    pub id: Id,
    pub unlocked: bool,
}

#[contractevent]
pub struct SharesUnlocked {
    #[topic]
    pub id: Id,
}

#[contractevent]
pub struct LoanDefaulted {
    #[topic]
    pub id: Id,
    /// Pledged shares that were still there for the buyer.
    pub shares: i128,
    pub paid_to_lender: i128,
    pub surplus_to_borrower: i128,
    pub delivered: bool,
}

#[contractevent]
pub struct SharesDelivered {
    #[topic]
    pub id: Id,
    pub shares: i128,
}

#[contract]
pub struct Lenora;

#[contractimpl]
impl Lenora {
    pub fn __constructor(e: &Env, fund: Address, cash: Address) {
        e.storage().instance().set(&Key::Config, &Config { fund, cash });
    }

    // ---- Lender ----

    /// Lock `cash` for borrowers. Terms can't change once posted.
    pub fn post_offer(
        e: &Env,
        lender: Address,
        cash: i128,
        interest_bps: u32,
        term_secs: u64,
    ) -> Id {
        lender.require_auth();
        require_positive(e, cash);
        require_fee(e, interest_bps);
        if !(MIN_TERM..=MAX_TERM).contains(&term_secs) {
            panic_with_error!(e, LenoraError::TermOutOfRange);
        }
        let id = next_id(e, &lender);
        let offer = Offer { lender: lender.clone(), cash, interest_bps, term_secs };
        put(e, &Key::Offer(id.clone()), &offer);
        cash_client(e).transfer(&lender, e.current_contract_address(), &cash);
        OfferPosted { id: id.clone(), cash }.publish(e);
        id
    }

    /// Take back whatever nobody has borrowed yet.
    pub fn cancel_offer(e: &Env, id: Id) {
        let offer = Self::offer(e, id.clone());
        offer.lender.require_auth();
        e.storage().persistent().remove(&Key::Offer(id));
        cash_client(e).transfer(&e.current_contract_address(), &offer.lender, &offer.cash);
    }

    // ---- Buyer ----

    /// Lock `cash` as a promise to buy shares at `price` if a borrower defaults.
    pub fn post_bid(e: &Env, buyer: Address, cash: i128, price: i128, fee_bps: u32) -> Id {
        buyer.require_auth();
        require_positive(e, cash);
        require_positive(e, price);
        require_fee(e, fee_bps);
        let id = next_id(e, &buyer);
        put(e, &Key::Bid(id.clone()), &Bid { buyer: buyer.clone(), cash, price, fee_bps });
        cash_client(e).transfer(&buyer, e.current_contract_address(), &cash);
        BidPosted { id: id.clone(), cash, price }.publish(e);
        id
    }

    /// Take back whatever isn't backing a loan.
    pub fn cancel_bid(e: &Env, id: Id) {
        let bid = Self::bid(e, id.clone());
        bid.buyer.require_auth();
        e.storage().persistent().remove(&Key::Bid(id));
        cash_client(e).transfer(&e.current_contract_address(), &bid.buyer, &bid.cash);
    }

    // ---- Borrower ----

    /// Lock `shares` in the borrower's own wallet and pay out `principal`, minus
    /// the buyer's fee. Everything happens, or nothing does.
    pub fn borrow(
        e: &Env,
        borrower: Address,
        offer_id: Id,
        bid_id: Id,
        shares: i128,
        principal: i128,
    ) -> Id {
        borrower.require_auth();
        require_positive(e, shares);
        require_positive(e, principal);

        let mut offer = Self::offer(e, offer_id.clone());
        let mut bid = Self::bid(e, bid_id.clone());
        if borrower == bid.buyer {
            panic_with_error!(e, LenoraError::BorrowerIsBuyer);
        }
        if principal > offer.cash {
            panic_with_error!(e, LenoraError::OfferTooSmall);
        }
        // Round against the borrower, so the lender is always fully covered.
        let due = principal + bps_up(principal, offer.interest_bps);
        let cover = shares * bid.price / PRICE_SCALE;
        if cover < due {
            panic_with_error!(e, LenoraError::NotCovered);
        }
        if cover > bid.cash {
            panic_with_error!(e, LenoraError::BidTooSmall);
        }
        let fee = bps_up(cover, bid.fee_bps);
        if fee >= principal {
            panic_with_error!(e, LenoraError::FeeTooHigh);
        }

        let fund = fund_client(e);
        if fund.is_frozen(&borrower) {
            panic_with_error!(e, LenoraError::WalletFrozen);
        }
        // Fails here if the issuer doesn't currently approve the buyer.
        IdentityVerifierClient::new(e, &fund.identity_verifier()).verify_identity(&bid.buyer);

        offer.cash -= principal;
        bid.cash -= cover;
        put(e, &Key::Offer(offer_id), &offer);
        put(e, &Key::Bid(bid_id), &bid);
        add_credit(e, &bid.buyer, fee);

        let id = next_id(e, &borrower);
        let deadline = e.ledger().timestamp() + offer.term_secs;
        let loan = Loan {
            borrower: borrower.clone(),
            lender: offer.lender,
            buyer: bid.buyer,
            shares,
            principal,
            due,
            paid: 0,
            cover,
            price: bid.price,
            deadline,
            status: Status::Open,
        };
        put(e, &Key::Loan(id.clone()), &loan);
        let locked = Self::locked(e, borrower.clone()) + shares;
        put(e, &Key::Locked(borrower.clone()), &locked);

        fund.freeze_partial_tokens(&borrower, &shares, &e.current_contract_address());
        if fund.get_frozen_tokens(&borrower) < locked {
            panic_with_error!(e, LenoraError::LockBroken);
        }
        cash_client(e).transfer(&e.current_contract_address(), &borrower, &(principal - fee));
        LoanOpened { id: id.clone(), shares, principal, due, deadline }.publish(e);
        id
    }

    /// Pay back what is owed before the deadline. The shares unlock at once.
    ///
    /// The lender and buyer are credited rather than paid directly, so neither
    /// can block a repayment by refusing to receive cash. Nor can the issuer: if
    /// the fund won't unlock the shares now, the loan is still repaid.
    pub fn repay(e: &Env, loan_id: Id) {
        let mut loan = Self::loan(e, loan_id.clone());
        loan.borrower.require_auth();
        require_open(e, &loan);
        if e.ledger().timestamp() >= loan.deadline {
            panic_with_error!(e, LenoraError::DeadlinePassed);
        }
        add_credit(e, &loan.lender, loan.due);
        add_credit(e, &loan.buyer, loan.cover);

        cash_client(e).transfer(&loan.borrower, e.current_contract_address(), &loan.due);
        let unlocked = release_lock(e, &loan.borrower, loan.shares);
        loan.status = if unlocked { Status::Repaid } else { Status::AwaitingUnlock };
        put(e, &Key::Loan(loan_id.clone()), &loan);
        LoanRepaid { id: loan_id, unlocked }.publish(e);
    }

    /// Pay back some of the loan before the deadline, and unlock the same part of
    /// the shares. The rest of the loan carries on with the same deadline.
    ///
    /// Shares are rounded against the borrower, so the buyer's cash that stays
    /// locked always covers what is still owed. The buyer gets the rest back now.
    ///
    /// If the fund won't unlock the shares, nothing is paid. `repay` still works.
    pub fn repay_part(e: &Env, loan_id: Id, amount: i128) {
        let mut loan = Self::loan(e, loan_id.clone());
        loan.borrower.require_auth();
        require_open(e, &loan);
        if e.ledger().timestamp() >= loan.deadline {
            panic_with_error!(e, LenoraError::DeadlinePassed);
        }
        require_positive(e, amount);
        if amount >= loan.due {
            panic_with_error!(e, LenoraError::NotAPart);
        }
        let due = loan.due - amount;
        let shares = (loan.shares * due + loan.due - 1) / loan.due;
        let cover = shares * loan.price / PRICE_SCALE;
        let freed = loan.shares - shares;

        add_credit(e, &loan.lender, amount);
        add_credit(e, &loan.buyer, loan.cover - cover);
        cash_client(e).transfer(&loan.borrower, e.current_contract_address(), &amount);
        if !release_lock(e, &loan.borrower, freed) {
            panic_with_error!(e, LenoraError::StillLocked);
        }
        loan.shares = shares;
        loan.due = due;
        loan.paid += amount;
        loan.cover = cover;
        put(e, &Key::Loan(loan_id.clone()), &loan);
        LoanPartRepaid { id: loan_id, paid: amount, shares: freed, due }.publish(e);
    }

    /// Unlock shares that the fund wouldn't unlock when the loan was repaid.
    /// Anyone can call this once the cause is fixed.
    pub fn unlock(e: &Env, loan_id: Id) {
        let mut loan = Self::loan(e, loan_id.clone());
        if loan.status != Status::AwaitingUnlock {
            panic_with_error!(e, LenoraError::NothingToUnlock);
        }
        if !release_lock(e, &loan.borrower, loan.shares) {
            panic_with_error!(e, LenoraError::StillLocked);
        }
        loan.status = Status::Repaid;
        put(e, &Key::Loan(loan_id.clone()), &loan);
        SharesUnlocked { id: loan_id }.publish(e);
    }

    // ---- After the deadline ----

    /// Close an overdue loan. Anyone can call this.
    ///
    /// The lender is always repaid in full from the buyer's locked cash. The
    /// buyer gets every pledged share still in the borrower's wallet, and the
    /// borrower gets whatever those shares are worth above the debt.
    ///
    /// If the issuer removed some of the shares, the buyer carries that loss. It
    /// is never more than the debt, and the buyer's fee is the price of it.
    pub fn settle(e: &Env, loan_id: Id) {
        let mut loan = Self::loan(e, loan_id.clone());
        require_open(e, &loan);
        if e.ledger().timestamp() < loan.deadline {
            panic_with_error!(e, LenoraError::DeadlineNotReached);
        }

        let fund = fund_client(e);
        let shares = loan.shares.min(shares_in_wallet(e, &loan.borrower));
        let worth = shares * loan.price / PRICE_SCALE;
        // `borrow` and `repay_part` make sure that `cover` is at least `due`.
        let to_lender = loan.due;
        let to_borrower = (worth - loan.due).max(0);

        add_credit(e, &loan.lender, to_lender);
        add_credit(e, &loan.borrower, to_borrower);
        add_credit(e, &loan.buyer, loan.cover - to_lender - to_borrower);

        let frozen_before = fund.get_frozen_tokens(&loan.borrower);
        let delivered = shares == 0
            || fund
                .try_forced_transfer(
                    &loan.borrower,
                    &loan.buyer,
                    &shares,
                    &e.current_contract_address(),
                )
                .is_ok_and(|r| r.is_ok());

        if delivered {
            finish_delivery(e, &loan.borrower, loan.shares, shares, frozen_before);
            loan.status = Status::Defaulted;
        } else {
            // Keep the lock record in step with what the buyer is still owed.
            add_locked(e, &loan.borrower, shares - loan.shares);
            loan.status = Status::AwaitingDelivery;
        }
        loan.shares = shares;
        loan.cover = 0;
        put(e, &Key::Loan(loan_id.clone()), &loan);
        LoanDefaulted {
            id: loan_id,
            shares,
            paid_to_lender: to_lender,
            surplus_to_borrower: to_borrower,
            delivered,
        }
        .publish(e);
    }

    /// Hand over shares that couldn't move when the loan was settled. Anyone can
    /// call this once the cause is fixed.
    ///
    /// If the issuer has since removed some of the shares, the buyer must sign,
    /// because they already paid and are accepting fewer.
    pub fn deliver(e: &Env, loan_id: Id) {
        let mut loan = Self::loan(e, loan_id.clone());
        if loan.status != Status::AwaitingDelivery {
            panic_with_error!(e, LenoraError::NothingToDeliver);
        }
        let shares = loan.shares.min(shares_in_wallet(e, &loan.borrower));
        if shares < loan.shares {
            loan.buyer.require_auth();
        }
        let fund = fund_client(e);
        let frozen_before = fund.get_frozen_tokens(&loan.borrower);
        if shares > 0 {
            fund.forced_transfer(
                &loan.borrower,
                &loan.buyer,
                &shares,
                &e.current_contract_address(),
            );
        }
        finish_delivery(e, &loan.borrower, loan.shares, shares, frozen_before);
        loan.shares = shares;
        loan.status = Status::Defaulted;
        put(e, &Key::Loan(loan_id.clone()), &loan);
        SharesDelivered { id: loan_id, shares }.publish(e);
    }

    /// Collect cash credited to `who`.
    pub fn withdraw(e: &Env, who: Address) -> i128 {
        who.require_auth();
        let amount = Self::credit(e, who.clone());
        if amount == 0 {
            panic_with_error!(e, LenoraError::NothingToWithdraw);
        }
        e.storage().persistent().remove(&Key::Credit(who.clone()));
        cash_client(e).transfer(&e.current_contract_address(), &who, &amount);
        amount
    }

    // ---- Views ----

    pub fn config(e: &Env) -> Config {
        e.storage().instance().get(&Key::Config).unwrap()
    }

    pub fn offer(e: &Env, id: Id) -> Offer {
        get(e, &Key::Offer(id))
    }

    pub fn bid(e: &Env, id: Id) -> Bid {
        get(e, &Key::Bid(id))
    }

    pub fn loan(e: &Env, id: Id) -> Loan {
        get(e, &Key::Loan(id))
    }

    /// Shares `borrower` has locked across all unfinished loans.
    pub fn locked(e: &Env, borrower: Address) -> i128 {
        e.storage().persistent().get(&Key::Locked(borrower)).unwrap_or(0)
    }

    pub fn credit(e: &Env, who: Address) -> i128 {
        e.storage().persistent().get(&Key::Credit(who)).unwrap_or(0)
    }

    /// False if the issuer unlocked or removed shares this borrower pledged.
    pub fn lock_intact(e: &Env, borrower: Address) -> bool {
        fund_client(e).get_frozen_tokens(&borrower) >= Self::locked(e, borrower)
    }
}

fn require_positive(e: &Env, amount: i128) {
    if amount <= 0 {
        panic_with_error!(e, LenoraError::AmountNotPositive);
    }
}

fn require_fee(e: &Env, bps: u32) {
    if bps as i128 > BPS {
        panic_with_error!(e, LenoraError::FeeTooHigh);
    }
}

fn require_open(e: &Env, loan: &Loan) {
    if loan.status != Status::Open {
        panic_with_error!(e, LenoraError::LoanNotOpen);
    }
}

/// `amount * bps / 10_000`, rounded up.
fn bps_up(amount: i128, bps: u32) -> i128 {
    (amount * bps as i128 + BPS - 1) / BPS
}

fn fund_client(e: &Env) -> RWATokenClient<'_> {
    RWATokenClient::new(e, &Lenora::config(e).fund)
}

fn shares_in_wallet(e: &Env, borrower: &Address) -> i128 {
    TokenClient::new(e, &Lenora::config(e).fund).balance(borrower)
}

fn cash_client(e: &Env) -> TokenClient<'_> {
    TokenClient::new(e, &Lenora::config(e).cash)
}

fn next_id(e: &Env, owner: &Address) -> Id {
    let key = Key::Opened(owner.clone());
    let n = e.storage().persistent().get(&key).unwrap_or(0u32) + 1;
    put(e, &key, &n);
    e.storage().instance().extend_ttl(59 * DAY_IN_LEDGERS, 60 * DAY_IN_LEDGERS);
    Id { owner: owner.clone(), n }
}

fn get<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(e: &Env, key: &Key) -> T {
    e.storage().persistent().get(key).unwrap_or_else(|| panic_with_error!(e, LenoraError::NotFound))
}

fn put<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(e: &Env, key: &Key, value: &T) {
    e.storage().persistent().set(key, value);
    e.storage().persistent().extend_ttl(key, 59 * DAY_IN_LEDGERS, 60 * DAY_IN_LEDGERS);
}

fn add_credit(e: &Env, who: &Address, amount: i128) {
    if amount > 0 {
        let total = Lenora::credit(e, who.clone()) + amount;
        put(e, &Key::Credit(who.clone()), &total);
    }
}

fn add_locked(e: &Env, borrower: &Address, change: i128) {
    let total = Lenora::locked(e, borrower.clone()) + change;
    put(e, &Key::Locked(borrower.clone()), &total);
}

/// Unlock `shares` in the wallet and drop them from the lock record. Returns
/// false, changing nothing, if the fund refuses.
///
/// If the issuer already unlocked some, release only what isn't still needed by
/// the borrower's other loans, so repaying one loan never weakens another.
fn release_lock(e: &Env, borrower: &Address, shares: i128) -> bool {
    let fund = fund_client(e);
    let needed = Lenora::locked(e, borrower.clone()) - shares;
    let release = shares.min(fund.get_frozen_tokens(borrower) - needed);
    let done = release <= 0
        || fund
            .try_unfreeze_partial_tokens(borrower, &release, &e.current_contract_address())
            .is_ok_and(|r| r.is_ok());
    if done {
        add_locked(e, borrower, -shares);
    }
    done
}

/// Clean up after `moved` of `pledged` shares left the borrower's wallet.
///
/// An unmodified OpenZeppelin token spends unlocked shares first and leaves the
/// pledged ones locked. If that happened, unlock the difference, so the borrower
/// keeps the free shares they never pledged.
fn finish_delivery(e: &Env, borrower: &Address, pledged: i128, moved: i128, frozen_before: i128) {
    add_locked(e, borrower, -pledged);
    let fund = fund_client(e);
    let frozen = fund.get_frozen_tokens(borrower);
    let still_locked = moved - (frozen_before - frozen);
    let spare = frozen - Lenora::locked(e, borrower.clone());
    let release = still_locked.min(spare);
    if release > 0 {
        fund.unfreeze_partial_tokens(borrower, &release, &e.current_contract_address());
    }
}
