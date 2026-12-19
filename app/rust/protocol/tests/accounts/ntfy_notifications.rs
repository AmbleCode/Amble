use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA, SESSION_OUTBOUND_MESSAGE_SCHEMA,
};
use amble_protocol::generated::ntfy_notifications::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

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
    assert_eq!(
        accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, request.clone()),
        request
    );
    rejects(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        with(&request, json!({ "principalId": "other" })),
    );
    rejects(
        &NTFY_SETTINGS_UPDATE_SCHEMA,
        with(&update(), json!({ "clientId": "other" })),
    );
}

#[test]
fn rejects_invalid_or_oversized_secrets() {
    for token in [
        "\r\nInjected: value".to_owned(),
        "\0".to_owned(),
        "a".repeat(4097),
    ] {
        rejects(
            &NTFY_SETTINGS_UPDATE_SCHEMA,
            with(
                &update(),
                json!({ "auth": { "action": "replace", "token": token } }),
            ),
        );
    }
}

#[test]
fn keeps_saved_secrets_outside_the_response_schema() {
    let settings = json!({
        "enabled": true,
        "serverUrl": "https://ntfy.example",
        "topic": "private-topic",
        "payloadScope": "status-only",
        "hasAuthToken": true,
        "revision": "revision",
    });
    let parsed = accepts(
        &SESSION_OUTBOUND_MESSAGE_SCHEMA,
        json!({
            "type": "notifications.ntfy.get.response",
            "payload": { "requestId": "get", "settings": settings },
        }),
    );
    assert_eq!(parsed["payload"]["settings"], settings);
    rejects(
        &NTFY_SETTINGS_SNAPSHOT_SCHEMA,
        with(&settings, json!({ "authToken": "test-secret" })),
    );
}

#[test]
fn retains_older_request_shapes_and_denies_fabricated_auth_updates() {
    accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        json!({ "type": "notifications.ntfy.get.request", "requestId": "get" }),
    );
    rejects(
        &NTFY_SETTINGS_UPDATE_SCHEMA,
        with(
            &update(),
            json!({ "auth": { "action": "keep", "token": "hidden" } }),
        ),
    );
}
