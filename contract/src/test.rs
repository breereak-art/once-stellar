use super::*;
use soroban_sdk::testutils::Address as _;
#[test]
fn settlement() {
    let e = Env::default();
    e.mock_all_auths();
    let id = e.register(Once, ());
    let c = OnceClient::new(&e, &id);
    let a = Address::generate(&e);
    let b = Address::generate(&e);
    let r = BytesN::from_array(&e, &[9; 32]);
    let asset = e.register_stellar_asset_contract_v2(a.clone()).address();
    token::StellarAssetClient::new(&e, &asset).mint(&a, &100);
    let t = token::Client::new(&e, &asset);
    assert!(c.try_pay(&a, &r, &b, &asset, &101).is_err());
    assert_eq!(c.receipt(&a, &r), None);
    let first = c.pay(&a, &r, &b, &asset, &10);
    assert_eq!(first, c.pay(&a, &r, &b, &asset, &10));
    assert_eq!(c.try_pay(&a, &r, &b, &asset, &11), Err(Ok(Error::Conflict)));
    assert_eq!(t.balance(&b), 10);
    c.pay(&b, &r, &a, &asset, &1);
    assert_eq!(t.balance(&b), 9);
}
