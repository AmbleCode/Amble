//! Counterpart of `ntfy_notifications` tests.

use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND, SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::ntfy_notifications::{
    NTFY_SETTINGS_SNAPSHOT_SCHEMA as SNAPSHOT, NTFY_SETTINGS_UPDATE_SCHEMA as UPDATE,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn update() -> Value {
    json!({
        "enabled": true,
        "serverUrl": "https://ntfy.example",
        "topic": "private-topic",
        "payloadScope": "status-only",
        "auth": { "action": "replace", "token": "test-secret" },
    })
}

#[test]
fn admits_bounded_configuration_without_caller_controlled_identity() {
    let request = json!({
        "type": "notifications.ntfy.update.request",
        "requestId": "save",
        "settings": update(),
    });
    assert_eq!(parsed(&INBOUND, &request), request);
    rejects(&INBOUND, &with(&request, json!({ "principalId": "other" })));
    rejects(&UPDATE, &with(&update(), json!({ "clientId": "other" })));
}

#[test]
fn rejects_invalid_or_oversized_secrets() {
    for token in [
        "\r\nInjected: value".to_owned(),
        "\0".to_owned(),
        "a".repeat(4097),
    ] {
        let auth = json!({ "action": "replace", "token": token });
        rejects(&UPDATE, &with(&update(), json!({ "auth": auth })));
    }
}

#[test]
fn keeps_saved_secrets_outside_the_response_schema() {
    let settings = json!({
        "enabled": true,
        "serverUrl": update()["serverUrl"],
        "topic": update()["topic"],
        "payloadScope": "status-only",
        "hasAuthToken": true,
        "revision": "revision",
    });
    let response = parsed(
        &OUTBOUND,
        &json!({
            "type": "notifications.ntfy.get.response",
            "payload": { "requestId": "get", "settings": settings },
        }),
    );
    assert_eq!(response["payload"]["settings"], settings);
    rejects(
        &SNAPSHOT,
        &with(&settings, json!({ "authToken": "test-secret" })),
    );
}

#[test]
fn retains_older_request_shapes_and_denies_fabricated_auth_updates() {
    parsed(
        &INBOUND,
        &json!({ "type": "notifications.ntfy.get.request", "requestId": "get" }),
    );
    let auth = json!({ "action": "keep", "token": "hidden" });
    rejects(&UPDATE, &with(&update(), json!({ "auth": auth })));
}
