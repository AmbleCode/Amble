use amble_protocol::generated::credential_pool::*;
use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA, WS_OUTBOUND_MESSAGE_SCHEMA,
};
use serde_json::json;

use crate::{accepts, rejects, with};

#[test]
fn accepts_every_operation_and_rejects_malformed_ones() {
    let base = json!({ "type": "provider.pool.request", "requestId": "r1" });
    for input in [
        json!({ "operation": "list" }),
        json!({ "operation": "add-key", "provider": "anthropic", "label": "Work", "apiKey": "sk" }),
        json!({ "operation": "login-start", "provider": "openai-codex" }),
        json!({ "operation": "login-finish", "flowId": "f", "code": "abc#state" }),
        json!({ "operation": "remove", "provider": "anthropic", "id": "abc123" }),
        json!({ "operation": "move", "provider": "anthropic", "id": "abc123", "position": 0 }),
        json!({ "operation": "reset", "provider": "anthropic" }),
        json!({ "operation": "refresh", "provider": "anthropic", "id": "abc123" }),
        json!({ "operation": "set-strategy", "provider": "anthropic", "strategy": "round_robin" }),
        json!({ "operation": "set-adopt", "enabled": true }),
        json!({ "operation": "import-hermes", "apply": false }),
    ] {
        accepts(&PROVIDER_POOL_REQUEST_SCHEMA, with(&base, input));
    }
    for input in [
        json!({ "operation": "login-start", "provider": "openrouter" }),
        json!({ "operation": "set-strategy", "provider": "anthropic", "strategy": "fastest" }),
        json!({ "operation": "move", "provider": "anthropic", "id": "abc123", "position": -1 }),
        json!({ "operation": "add-key", "provider": "anthropic", "label": " ", "apiKey": "sk" }),
        json!({ "operation": "nope" }),
    ] {
        rejects(&PROVIDER_POOL_REQUEST_SCHEMA, with(&base, input));
    }
}

#[test]
fn is_part_of_the_session_message_unions() {
    accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        json!({ "type": "provider.pool.request", "requestId": "r1", "operation": "list" }),
    );
    let response = json!({
        "type": "provider.pool.response",
        "payload": {
            "requestId": "r1",
            "entries": [{
                "id": "abc123",
                "provider": "anthropic",
                "label": "Work",
                "authType": "api_key",
                "source": "manual",
                "priority": 0,
                "status": "ok",
                "requestCount": 0,
                "borrowed": false,
            }],
            "strategies": { "anthropic": "fill_first" },
            "adoptExternalLogins": false,
        },
    });
    accepts(&PROVIDER_POOL_RESPONSE_SCHEMA, response.clone());
    accepts(
        &WS_OUTBOUND_MESSAGE_SCHEMA,
        json!({ "type": "session", "message": response }),
    );
}

#[test]
fn has_no_field_that_can_carry_a_stored_token() {
    // The entry's wire fields, as the generated type declares them.
    let source = include_str!("../../src/generated/credential_pool.rs");
    let start = source
        .find("\"authType\"")
        .and_then(|at| source[..at].rfind("wire_struct!("))
        .expect("the entry struct");
    let shape = &source[start..start + source[start..].find("});").expect("end of struct")];
    assert!(shape.contains("\"requestCount\""));
    for token in ["accessToken", "refreshToken", "apiKey", "idToken"] {
        assert!(!shape.contains(token), "{token}");
    }
}
