extern crate std;

use lenora::{Id, Lenora, LenoraClient, LenoraError, Status};
use soroban_sdk::{
    testutils::{
        Address as _, AuthorizedFunction, AuthorizedInvocation, EnvTestConfig, IssuerFlags, Ledger,
        MockAuth, MockAuthInvoke, StellarAssetIssuer,
    },
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, BytesN, Env, IntoVal, Symbol, Val, Vec,
};

use crate::{Safes, SafesClient, SafesError};

/// The exact code that is deployed. `npm run verify` compares it with the ledger.
const SAFE_WASM: &[u8] = include_bytes!("../testdata/safe.wasm");
const ONE: i128 = 10_000_000;
const TERM: u64 = 3_600;
const DUE: i128 = 909 * ONE / 10;

struct World {
    e: Env,
    issuer: StellarAssetIssuer,
    lender: Address,
    buyer: Address,
    borrower: Address,
    asset: TokenClient<'static>,
    admin: StellarAssetClient<'static>,
    cash: TokenClient<'static>,
    safes: SafesClient<'static>,
    lenora: LenoraClient<'static>,
}

/// The same people and terms as Lenora's own tests, with a classic Stellar asset
/// whose issuer can block wallets and take shares back, as USTRY's can.
fn world() -> World {
    let e = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false });
    e.mock_all_auths();
    e.ledger().set_timestamp(1_000_000);
    let [admin_key, lender, buyer, borrower, lenora_id] = [(); 5].map(|_| Address::generate(&e));

    let stock = e.register_stellar_asset_contract_v2(admin_key.clone());
    stock.issuer().set_flag(IssuerFlags::RevocableFlag);
    stock.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
    let dollar = e.register_stellar_asset_contract_v2(admin_key);
    let safe_code = e.deployer().upload_contract_wasm(Bytes::from_slice(&e, SAFE_WASM));

    // Each contract names the other for good, so Lenora's address is chosen first.
    let safes = SafesClient::new(&e, &e.register(Safes, (stock.address(), &lenora_id, safe_code)));
    e.register_at(&lenora_id, Lenora, (&safes.address, dollar.address()));

    let w = World {
        issuer: stock.issuer(),
        asset: TokenClient::new(&e, &stock.address()),
        admin: StellarAssetClient::new(&e, &stock.address()),
        cash: TokenClient::new(&e, &dollar.address()),
        lenora: LenoraClient::new(&e, &lenora_id),
        e,
        lender,
        buyer,
        borrower,
        safes,
    };
    w.admin.mint(&w.borrower, &(150 * ONE));
    let give = StellarAssetClient::new(&w.e, &w.cash.address);
    give.mint(&w.borrower, &(100 * ONE));
    give.mint(&w.lender, &(1_000 * ONE));
    give.mint(&w.buyer, &(1_000 * ONE));
    w
}

impl World {
    fn post(&self) -> (Id, Id) {
        (
            self.lenora.post_offer(&self.lender, &(1_000 * ONE), &100, &TERM),
            self.lenora.post_bid(&self.buyer, &(1_000 * ONE), &(98 * ONE / 100), &50),
        )
    }

    /// 100 shares for 90 dollars: 90.9 owed, 98 covered.
    fn open(&self) -> Id {
        let (offer, bid) = self.post();
        self.lenora.borrow(&self.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE))
    }

    fn pass_deadline(&self) {
        self.e.ledger().with_mut(|l| l.timestamp += TERM);
    }

    fn safe(&self) -> Address {
        self.safes.safe_of(&self.borrower)
    }
}

macro_rules! assert_fails {
    ($call:expr, $err:expr) => {
        assert_eq!($call.err().unwrap().unwrap(), $err.into())
    };
}

// ---- The two endings ----

#[test]
fn borrowing_moves_the_pledged_shares_into_the_borrowers_own_safe() {
    let w = world();
    assert!(!w.safe().exists());
    w.open();
    assert_eq!(w.asset.balance(&w.borrower), 50 * ONE);
    assert_eq!(w.asset.balance(&w.safe()), 100 * ONE);
    assert_eq!(w.asset.balance(&w.safes.address), 0);
    assert_eq!(w.asset.balance(&w.lenora.address), 0);
    assert!(w.lenora.lock_intact(&w.borrower));
}

#[test]
fn repaying_brings_every_share_back() {
    let w = world();
    let id = w.open();
    w.lenora.repay(&id);
    assert_eq!(w.asset.balance(&w.borrower), 150 * ONE);
    assert_eq!(w.asset.balance(&w.safe()), 0);
    assert_eq!(w.lenora.withdraw(&w.lender), DUE);
    assert_eq!(w.lenora.loan(&id).status, Status::Repaid);
}

#[test]
fn paying_part_brings_the_same_part_back() {
    let w = world();
    let id = w.open();
    w.lenora.repay_part(&id, &(DUE / 2));
    assert_eq!(w.asset.balance(&w.borrower), 100 * ONE);
    assert_eq!(w.asset.balance(&w.safe()), 50 * ONE);
    assert_eq!(w.lenora.credit(&w.lender), DUE / 2);
    // A blocked safe can't give shares back, so it doesn't take the payment.
    w.admin.set_authorized(&w.safe(), &false);
    assert_fails!(w.lenora.try_repay_part(&id, &ONE), LenoraError::StillLocked);
    w.admin.set_authorized(&w.safe(), &true);
    w.lenora.repay(&id);
    assert_eq!(w.asset.balance(&w.borrower), 150 * ONE);
    assert_eq!(w.lenora.withdraw(&w.lender), DUE);
}

#[test]
fn after_the_deadline_the_buyer_gets_the_shares_and_the_lender_the_cash() {
    let w = world();
    let id = w.open();
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.asset.balance(&w.buyer), 100 * ONE);
    assert_eq!(w.asset.balance(&w.borrower), 50 * ONE);
    assert_eq!(w.lenora.withdraw(&w.lender), DUE);
    assert_eq!(w.lenora.withdraw(&w.borrower), 98 * ONE - DUE);
    assert_eq!(w.lenora.locked(&w.borrower), 0);
}

#[test]
fn a_second_loan_uses_the_same_safe_and_the_first_never_unlocks_it() {
    let w = world();
    let (offer, bid) = w.post();
    let a = w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    let b = w.lenora.borrow(&w.borrower, &offer, &bid, &(50 * ONE), &(40 * ONE));
    assert_eq!(w.asset.balance(&w.safe()), 150 * ONE);
    w.lenora.repay(&a);
    assert_eq!(w.asset.balance(&w.safe()), 50 * ONE);
    w.pass_deadline();
    w.lenora.settle(&b);
    assert_eq!(w.asset.balance(&w.buyer), 50 * ONE);
    assert_eq!(w.asset.balance(&w.safe()), 0);
}

// ---- Who can touch a safe ----

/// Everyone's signature is available here except the keeper's own approval,
/// which only the `safes` contract can give.
#[test]
fn nobody_can_take_shares_out_of_a_safe_directly() {
    let w = world();
    w.open();
    w.e.set_auths(&[]);
    let safe = crate::SafeClient::new(&w.e, &w.safe());
    assert!(safe.try_send(&w.borrower, &ONE).is_err());
    for who in [&w.borrower, &w.lender, &w.buyer] {
        let args = (&w.borrower, &ONE).into_val(&w.e);
        let invoke =
            MockAuthInvoke { contract: &safe.address, fn_name: "send", args, sub_invokes: &[] };
        let auths = [MockAuth { address: who, invoke: &invoke }];
        assert!(safe.mock_auths(&auths).try_send(&w.borrower, &ONE).is_err());
    }
    assert_eq!(w.asset.balance(&w.safe()), 100 * ONE);
}

#[test]
fn only_its_own_lenora_can_lock_or_release() {
    let w = world();
    w.open();
    let stranger = Address::generate(&w.e);
    let (who, to, n) = (&w.borrower, &w.lender, &ONE);
    assert_fails!(w.safes.try_freeze_partial_tokens(who, n, &stranger), SafesError::NotLenora);
    assert_fails!(w.safes.try_unfreeze_partial_tokens(who, n, &stranger), SafesError::NotLenora);
    assert_fails!(w.safes.try_forced_transfer(who, to, n, &stranger), SafesError::NotLenora);
    // Naming Lenora isn't enough. The call has to come from it.
    w.e.set_auths(&[]);
    assert!(w.safes.try_forced_transfer(who, to, n, &w.lenora.address).is_err());
    assert!(w.safes.try_unfreeze_partial_tokens(who, n, &w.lenora.address).is_err());
    assert!(w.safes.try_freeze_partial_tokens(who, n, &w.lenora.address).is_err());
}

#[test]
fn the_borrower_signs_for_exactly_the_shares_they_pledge() {
    let w = world();
    w.open();
    let auths = w.e.auths();
    let (_, signed) = auths.iter().find(|(who, _)| *who == w.borrower).unwrap();
    fn all(call: &AuthorizedInvocation, into: &mut std::vec::Vec<(Address, Symbol, Vec<Val>)>) {
        if let AuthorizedFunction::Contract(f) = &call.function {
            into.push(f.clone());
        }
        call.sub_invocations.iter().for_each(|c| all(c, into));
    }
    let mut calls = std::vec::Vec::new();
    all(signed, &mut calls);
    let moves: std::vec::Vec<_> = calls.iter().filter(|c| c.0 == w.asset.address).collect();
    let args: Vec<Val> = (&w.borrower, &w.safe(), &(100 * ONE)).into_val(&w.e);
    assert_eq!(moves.len(), 1);
    assert_eq!(moves[0].1, Symbol::new(&w.e, "transfer"));
    assert_eq!(moves[0].2, args);
}

#[test]
fn every_borrower_has_a_different_safe() {
    let w = world();
    let other = Address::generate(&w.e);
    assert_ne!(w.safes.safe_of(&other), w.safe());
    assert_eq!(w.safes.balance(&other), 0);
}

// ---- What the issuer can do ----

#[test]
fn the_lender_is_repaid_even_if_the_issuer_takes_every_pledged_share() {
    let w = world();
    let id = w.open();
    w.admin.clawback(&w.safe(), &(100 * ONE));
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.lenora.withdraw(&w.lender), DUE);
    assert_eq!(w.lenora.withdraw(&w.buyer), 98 * ONE - DUE + 49 * ONE / 100);
    assert_eq!(w.lenora.loan(&id).status, Status::Defaulted);
}

#[test]
fn taking_shares_from_one_borrower_never_touches_another() {
    let w = world();
    let (offer, bid) = w.post();
    let other = Address::generate(&w.e);
    w.admin.mint(&other, &(100 * ONE));
    w.lenora.borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    let safe_loan = w.lenora.borrow(&other, &offer, &bid, &(100 * ONE), &(90 * ONE));
    w.admin.clawback(&w.safe(), &(100 * ONE));

    StellarAssetClient::new(&w.e, &w.cash.address).mint(&other, &(10 * ONE));
    w.lenora.repay(&safe_loan);
    assert_eq!(w.asset.balance(&other), 100 * ONE);
}

/// If the issuer took some of the shares, repaying returns the ones that are left.
#[test]
fn repaying_returns_what_the_issuer_left() {
    let w = world();
    let id = w.open();
    w.admin.clawback(&w.safe(), &(40 * ONE));
    w.lenora.repay(&id);
    assert_eq!(w.asset.balance(&w.borrower), 110 * ONE);
    assert_eq!(w.lenora.locked(&w.borrower), 0);
}

#[test]
fn a_blocked_safe_delays_the_shares_and_never_the_money() {
    let w = world();
    let id = w.open();
    w.admin.set_authorized(&w.safe(), &false);
    w.lenora.repay(&id);
    assert_eq!(w.lenora.withdraw(&w.lender), DUE);
    assert_eq!(w.lenora.loan(&id).status, Status::AwaitingUnlock);
    assert_fails!(w.lenora.try_unlock(&id), LenoraError::StillLocked);

    w.admin.set_authorized(&w.safe(), &true);
    w.lenora.unlock(&id);
    assert_eq!(w.asset.balance(&w.borrower), 150 * ONE);
}

#[test]
fn a_blocked_buyer_waits_while_the_lender_is_paid() {
    let w = world();
    let id = w.open();
    w.admin.set_authorized(&w.buyer, &false);
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.lenora.withdraw(&w.lender), DUE);
    assert_eq!(w.lenora.loan(&id).status, Status::AwaitingDelivery);
    assert_eq!(w.asset.balance(&w.safe()), 100 * ONE);

    w.admin.set_authorized(&w.buyer, &true);
    w.lenora.deliver(&id);
    assert_eq!(w.asset.balance(&w.buyer), 100 * ONE);
}

/// An asset like BENJI starts every wallet blocked. The issuer then has to
/// approve the borrower's safe once, and until then no loan can start.
#[test]
fn a_fund_that_approves_every_holder_also_approves_the_safe() {
    let w = world();
    w.issuer.set_flag(IssuerFlags::RequiredFlag);
    w.admin.set_authorized(&w.buyer, &true);
    let (offer, bid) = w.post();
    let borrow = || w.lenora.try_borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    assert!(borrow().is_err());
    w.admin.set_authorized(&w.safe(), &true);
    borrow().unwrap().unwrap();
    assert_eq!(w.asset.balance(&w.safe()), 100 * ONE);
}

// ---- Clear refusals ----

#[test]
fn a_loan_needs_a_buyer_who_can_receive_the_shares() {
    let w = world();
    let (offer, bid) = w.post();
    w.admin.set_authorized(&w.buyer, &false);
    let refused = w.lenora.try_borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    assert_fails!(refused, SafesError::BuyerCannotHold);
    // An ordinary account that hasn't added the asset can't receive it either.
    let account = "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ";
    let stranger = Address::from_str(&w.e, account);
    assert_fails!(w.safes.try_verify_identity(&stranger), SafesError::BuyerCannotHold);
}

#[test]
fn a_blocked_borrower_cannot_start_a_loan() {
    let w = world();
    let (offer, bid) = w.post();
    w.admin.set_authorized(&w.borrower, &false);
    let refused = w.lenora.try_borrow(&w.borrower, &offer, &bid, &(100 * ONE), &(90 * ONE));
    assert_fails!(refused, LenoraError::WalletFrozen);
}

#[test]
fn nobody_can_pledge_more_than_they_hold() {
    let w = world();
    let (offer, bid) = w.post();
    let refused = w.lenora.try_borrow(&w.borrower, &offer, &bid, &(151 * ONE), &(90 * ONE));
    assert_fails!(refused, SafesError::NotEnoughShares);
    let zero = w.safes.try_freeze_partial_tokens(&w.borrower, &0, &w.lenora.address);
    assert_fails!(zero, SafesError::AmountNotPositive);
    let less = w.safes.try_forced_transfer(&w.borrower, &w.buyer, &-ONE, &w.lenora.address);
    assert_fails!(less, SafesError::AmountNotPositive);
}

/// Shares sent to a safe by mistake or on purpose don't change what anyone is owed.
#[test]
fn a_gift_to_a_safe_changes_nothing_for_the_loan() {
    let w = world();
    let id = w.open();
    w.admin.mint(&w.safe(), &(7 * ONE));
    w.pass_deadline();
    w.lenora.settle(&id);
    assert_eq!(w.asset.balance(&w.buyer), 100 * ONE);
    assert_eq!(w.lenora.credit(&w.borrower), 98 * ONE - DUE);
}

// ---- Anything, in any order ----

/// Small repeatable random numbers, so a failure can be run again.
struct Dice(u64);
impl Dice {
    fn roll(&mut self, sides: u64) -> u64 {
        self.0 = self.0.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963);
        (self.0 >> 33) % sides
    }
}

/// Two people borrow, repay and miss deadlines while the issuer blocks wallets
/// and takes shares back. After every step no share has appeared or gone missing,
/// and in the end every lender's loan is paid to the last unit.
#[test]
fn random_histories_never_lose_a_share_or_a_lenders_dollar() {
    let mut parts = 0;
    for seed in 0..120 {
        let mut dice = Dice(seed * 7_919 + 1);
        let w = world();
        let other = Address::generate(&w.e);
        w.admin.mint(&other, &(150 * ONE));
        StellarAssetClient::new(&w.e, &w.cash.address).mint(&other, &(100 * ONE));
        StellarAssetClient::new(&w.e, &w.cash.address).mint(&w.borrower, &(400 * ONE));
        let people = [w.borrower.clone(), other];
        let blockable = [w.safe(), w.safes.safe_of(&people[1]), w.buyer.clone(), people[0].clone()];
        let (offer, bid) = w.post();
        let mut loans = std::vec::Vec::new();
        let mut taken = 0;

        for _ in 0..14 {
            let who = &people[dice.roll(2) as usize];
            match dice.roll(10) {
                0..=2 => {
                    let shares = (1 + dice.roll(60) as i128) * ONE;
                    let cash = shares * 9 / 10;
                    if let Ok(Ok(id)) = w.lenora.try_borrow(who, &offer, &bid, &shares, &cash) {
                        loans.push(id);
                    }
                }
                3 if !loans.is_empty() => {
                    let id = &loans[dice.roll(loans.len() as u64) as usize];
                    let _ = w.lenora.try_repay(id);
                }
                8 | 9 if !loans.is_empty() => {
                    let id = &loans[dice.roll(loans.len() as u64) as usize];
                    let some = 1 + dice.roll(w.lenora.loan(id).due as u64) as i128;
                    if let Ok(Ok(())) = w.lenora.try_repay_part(id, &some) {
                        parts += 1;
                    }
                }
                4 => {
                    let safe = w.safes.safe_of(who);
                    let some = w.asset.balance(&safe) * dice.roll(5) as i128 / 4;
                    if some > 0 && w.admin.try_clawback(&safe, &some).is_ok() {
                        taken += some;
                    }
                }
                5 | 6 => {
                    let target = &blockable[dice.roll(4) as usize];
                    w.admin.set_authorized(target, &(dice.roll(2) == 0));
                }
                _ => w.e.ledger().with_mut(|l| l.timestamp += TERM / 3),
            }
            let everywhere: i128 = people
                .iter()
                .flat_map(|p| [p.clone(), w.safes.safe_of(p)])
                .chain([w.buyer.clone()])
                .map(|a| w.asset.balance(&a))
                .sum();
            assert_eq!(everywhere + taken, 300 * ONE, "seed {seed}");
        }

        w.pass_deadline();
        for id in &loans {
            if w.lenora.loan(id).status == Status::Open {
                w.lenora.settle(id);
            }
        }
        let owed: i128 = loans.iter().map(|id| w.lenora.loan(id)).map(|l| l.paid + l.due).sum();
        assert_eq!(w.lenora.credit(&w.lender), owed, "seed {seed}");

        // Once nobody is blocked any more, everything waiting can be finished.
        blockable.iter().for_each(|a| w.admin.set_authorized(a, &true));
        for id in &loans {
            match w.lenora.loan(id).status {
                Status::AwaitingUnlock => w.lenora.unlock(id),
                Status::AwaitingDelivery => w.lenora.deliver(id),
                _ => {}
            }
        }
        for who in &people {
            assert_eq!(w.lenora.locked(who), 0, "seed {seed}");
        }
    }
    assert!(parts >= 50, "{parts}");
}

#[test]
fn the_settings_are_what_the_deployer_chose() {
    let w = world();
    let config = w.safes.config();
    let code: BytesN<32> = w.e.crypto().sha256(&Bytes::from_slice(&w.e, SAFE_WASM)).to_bytes();
    assert_eq!((config.asset, config.lenora), (w.asset.address, w.lenora.address));
    assert_eq!(config.safe_code, code);
}
