//! What a lending contract with only the `lien` role can and can't do.

use issuer_rules::{IssuerRules, IssuerRulesClient};
use soroban_sdk::{testutils::Address as _, vec, Address, Env, String};

use crate::{FundError, FundToken, FundTokenClient, LIEN};

struct World {
    e: Env,
    issuer: Address,
    lien: Address,
    holder: Address,
    other: Address,
    fund: FundTokenClient<'static>,
}

fn world() -> World {
    let e = Env::default();
    e.mock_all_auths();
    let [issuer, lien, holder, other] = [(); 4].map(|_| Address::generate(&e));
    let rules = IssuerRulesClient::new(&e, &e.register(IssuerRules, (&issuer,)));
    let id = e.register(
        FundToken,
        (
            String::from_str(&e, "Test Fund"),
            String::from_str(&e, "tFUND"),
            &issuer,
            &rules.address,
            &rules.address,
        ),
    );
    let fund = FundTokenClient::new(&e, &id);
    fund.grant_role(&lien, &LIEN, &issuer);
    rules.approve(&holder, &issuer);
    rules.approve(&other, &issuer);
    fund.mint(&holder, &100, &issuer);
    World { e, issuer, lien, holder, other, fund }
}

#[test]
fn it_cannot_take_shares_nobody_pledged() {
    let w = world();
    let err = w.fund.try_forced_transfer(&w.holder, &w.other, &1, &w.lien);
    assert_eq!(err.err().unwrap().unwrap(), FundError::ExceedsPledge.into());
}

#[test]
fn it_cannot_take_more_than_was_pledged() {
    let w = world();
    w.fund.freeze_partial_tokens(&w.holder, &40, &w.lien);
    assert!(w.fund.try_forced_transfer(&w.holder, &w.other, &41, &w.lien).is_err());
    w.fund.forced_transfer(&w.holder, &w.other, &40, &w.lien);
    assert!(w.fund.try_forced_transfer(&w.holder, &w.other, &1, &w.lien).is_err());
    assert_eq!((w.fund.balance(&w.holder), w.fund.get_frozen_tokens(&w.holder)), (60, 0));
}

#[test]
fn it_cannot_undo_the_issuers_own_freeze() {
    let w = world();
    w.fund.freeze_partial_tokens(&w.holder, &50, &w.issuer);
    assert!(w.fund.try_unfreeze_partial_tokens(&w.holder, &1, &w.lien).is_err());
}

#[test]
fn it_cannot_lock_shares_without_the_holder() {
    let w = world();
    w.e.set_auths(&[]);
    w.e.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &w.lien,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &w.fund.address,
            fn_name: "freeze_partial_tokens",
            args: soroban_sdk::IntoVal::into_val(&(&w.holder, 10i128, &w.lien), &w.e),
            sub_invokes: &[],
        },
    }]);
    assert!(w.fund.try_freeze_partial_tokens(&w.holder, &10, &w.lien).is_err());
}

#[test]
fn it_has_no_issuer_powers() {
    let w = world();
    let (h, o, l) = (&w.holder, &w.other, &w.lien);
    let (hs, os, one) = (vec![&w.e, h.clone()], vec![&w.e, o.clone()], vec![&w.e, 1i128]);
    assert!(w.fund.try_mint(l, &1, l).is_err());
    assert!(w.fund.try_burn(h, &1, l).is_err());
    assert!(w.fund.try_recover_balance(h, o, l).is_err());
    assert!(w.fund.try_set_address_frozen(h, &true, l).is_err());
    assert!(w.fund.try_batch_mint(&hs, &one, l).is_err());
    assert!(w.fund.try_batch_burn(&hs, &one, l).is_err());
    assert!(w.fund.try_batch_forced_transfer(&hs, &os, &one, l).is_err());
    assert!(w.fund.try_batch_set_address_frozen(&hs, &vec![&w.e, true], l).is_err());
    assert!(w.fund.try_batch_freeze_partial_tokens(&hs, &one, l).is_err());
    assert!(w.fund.try_batch_unfreeze_partial_tokens(&hs, &one, l).is_err());
    assert!(w.fund.try_set_compliance(o, l).is_err());
    assert!(w.fund.try_set_identity_verifier(o, l).is_err());
    assert!(w.fund.try_grant_role(l, &crate::MANAGER, l).is_err());
}

#[test]
fn amounts_must_be_positive() {
    let w = world();
    w.fund.freeze_partial_tokens(&w.holder, &10, &w.lien);
    for bad in [0, -5] {
        assert!(w.fund.try_freeze_partial_tokens(&w.holder, &bad, &w.lien).is_err());
        assert!(w.fund.try_unfreeze_partial_tokens(&w.holder, &bad, &w.lien).is_err());
        assert!(w.fund.try_forced_transfer(&w.holder, &w.other, &bad, &w.lien).is_err());
    }
}

#[test]
fn a_stranger_has_no_powers() {
    let w = world();
    assert!(w.fund.try_freeze_partial_tokens(&w.holder, &1, &w.other).is_err());
    assert!(w.fund.try_forced_transfer(&w.holder, &w.other, &1, &w.other).is_err());
}
