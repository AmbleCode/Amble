//! Counterpart of `owner-account-transfer.test.ts`.

use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND, SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::owner_account_transfer::{
    OWNER_ACCOUNT_TRANSFER_REQUEST_SCHEMA as REQUEST,
    OWNER_ACCOUNT_TRANSFER_RESPONSE_SCHEMA as RESPONSE, TRANSFER_ENVELOPE_SCHEMA as ENVELOPE,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

#[test]
fn preserves_ordinary_account_requests_and_negotiates_the_new_operation_separately() {
    parsed(
        &INBOUND,
        &json!({
            "type": "provider.keys.request",
            "requestId": "old",
            "operation": "list-accounts",
        }),
    );
    parsed(
        &INBOUND,
        &json!({
            "type": "owner.accounts.transfer.request",
            "requestId": "new",
            "operation": "inspect",
        }),
    );
    parsed(
        &OUTBOUND,
        &json!({
            "type": "owner.accounts.transfer.response",
            "payload": { "requestId": "new", "diagnostic": "OWNER_ACCOUNT_DENIED" },
        }),
    );
    // Prior feature objects are additive/stripping. Absence does not grant the new operation.
    // The TypeScript builds that old object in the test; this is the same stripping by hand.
    let mut features = json!({ "remoteModels": true, "ownerAccountTransfer": true });
    let known = features.as_object_mut().unwrap();
    known.retain(|key, _| key == "remoteModels");
    assert_eq!(features, json!({ "remoteModels": true }));
}

#[test]
fn strictly_refuses_arbitrary_paths_commands_unknown_providers_and_unbounded_ids() {
    let base = json!({
        "type": "owner.accounts.transfer.request",
        "requestId": "r",
        "operation": "inspect",
    });
    for patch in [
        json!({ "file": "auth.json" }),
        json!({ "requestId": "a".repeat(201) }),
        json!({ "operation": "export", "command": "anything" }),
        json!({ "operation": "prepare", "provider": "other" }),
    ] {
        rejects(&REQUEST, &with(&base, patch));
    }
}

#[test]
fn bounds_account_metadata_and_uses_fixed_diagnostic_codes() {
    let response =
        |payload: Value| json!({ "type": "owner.accounts.transfer.response", "payload": payload });
    parsed(
        &RESPONSE,
        &response(json!({ "requestId": "r", "accounts": [] })),
    );
    rejects(
        &RESPONSE,
        &response(json!({ "requestId": "r", "credential": "secret" })),
    );
    rejects(
        &RESPONSE,
        &response(json!({ "requestId": "r", "diagnostic": "secret-native-error" })),
    );
    rejects(&ENVELOPE, &json!({ "ciphertext": "a".repeat(100_000) }));
}
