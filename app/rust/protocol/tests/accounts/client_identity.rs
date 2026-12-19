use amble_protocol::generated::client_identity::IDENTITY_DENIED_SCHEMA;
use serde_json::json;

use crate::{accepts, rejects};

#[test]
fn accepts_a_bounded_identity_denial_verdict_and_preserves_the_code() {
    let denial = json!({ "type": "lyre.identity.denied", "code": "OWNER_ACCOUNT_DENIED" });
    assert_eq!(accepts(&IDENTITY_DENIED_SCHEMA, denial.clone()), denial);
    accepts(
        &IDENTITY_DENIED_SCHEMA,
        json!({ "type": "lyre.identity.denied", "code": "A_NEW_HOST_VERDICT" }),
    );
}

#[test]
fn rejects_unbounded_malformed_or_extended_denial_envelopes() {
    for value in [
        json!({ "type": "lyre.identity.denied", "code": "lower_case" }),
        json!({ "type": "lyre.identity.denied", "code": "AB" }),
        json!({ "type": "lyre.identity.denied", "code": "OWNER_ACCOUNT_DENIED", "message": "private detail" }),
        json!({ "type": "lyre.identity.denied", "code": "" }),
        json!({ "type": "lyre.identity.denied" }),
        json!({ "type": "lyre.identity.challenge", "code": "OWNER_ACCOUNT_DENIED" }),
    ] {
        rejects(&IDENTITY_DENIED_SCHEMA, value);
    }
}
