use amble_protocol::generated::account_access::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with, without};

fn context() -> Value {
    json!({
        "purpose": "local-host-owner-binding",
        "hostId": "host-1",
        "daemonPublicKeyB64": "A".repeat(43) + "=",
        "challenge": "a".repeat(64),
    })
}

#[test]
fn host_proof_context_rejects_noncanonical_keys_and_caller_selected_authority() {
    let context = context();
    assert_eq!(
        accepts(&ACCOUNT_HOST_BINDING_CONTEXT_SCHEMA, context.clone()),
        context
    );
    for extra in [
        json!({ "purpose": "billing" }),
        json!({ "hostId": "host/other" }),
        json!({ "challenge": "A".repeat(64) }),
        json!({ "daemonPublicKeyB64": "A".repeat(42) + "B=" }),
        json!({ "daemonPublicKeyB64": "A".repeat(44) }),
        json!({ "ownerAccountId": "another-account" }),
        json!({ "role": "owner" }),
        json!({ "accessToken": "secret" }),
    ] {
        rejects(&ACCOUNT_HOST_BINDING_CONTEXT_SCHEMA, with(&context, extra));
    }
    rejects(
        &ACCOUNT_HOST_CHALLENGE_REQUEST_SCHEMA,
        json!({ "hostId": "caller-host" }),
    );
    rejects(
        &ACCOUNT_HOST_BINDING_BIND_REQUEST_SCHEMA,
        json!({ "context": context, "proof": "b".repeat(64), "userId": "caller" }),
    );
}

#[test]
fn verified_proof_requires_account_session_and_valid_expiry_public_status_carries_no_proof() {
    let verified = with(
        &context(),
        json!({
            "userId": "11111111-1111-4111-8111-111111111111",
            "sessionId": "22222222-2222-4222-8222-222222222222",
            "expiresAt": "2026-09-12T20:00:00+00:00",
        }),
    );
    assert_eq!(
        accepts(&ACCOUNT_HOST_PROOF_VERIFIED_SCHEMA, verified.clone()),
        verified
    );
    for bad in [
        with(&verified, json!({ "userId": "" })),
        without(&verified, "sessionId"),
        with(&verified, json!({ "expiresAt": "tomorrow" })),
        with(&verified, json!({ "token": "secret" })),
    ] {
        rejects(&ACCOUNT_HOST_PROOF_VERIFIED_SCHEMA, bad);
    }
    let bound = accepts(
        &ACCOUNT_HOST_BINDING_STATUS_SCHEMA,
        json!({ "phase": "bound", "hostId": "host-1", "expiresAt": verified["expiresAt"] }),
    );
    assert_eq!(bound["phase"], "bound");
    for value in [
        json!({ "phase": "bound", "hostId": "host-1" }),
        json!({ "phase": "unbound", "hostId": "host-1", "expiresAt": verified["expiresAt"] }),
        json!({
            "phase": "bound",
            "hostId": "host-1",
            "expiresAt": verified["expiresAt"],
            "proof": "b".repeat(64),
        }),
    ] {
        rejects(&ACCOUNT_HOST_BINDING_STATUS_SCHEMA, value);
    }
}
