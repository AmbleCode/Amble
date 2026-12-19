//! Counterpart of `watch-live-runtime.test.ts`.

use amble_protocol::generated::watch_live_runtime as schemas;
use serde_json::json;

use crate::direct_input::support::*;

#[test]
fn accepts_the_three_owner_requests() {
    accepts(
        &schemas::WATCH_LIVE_RUNTIME_STATUS_REQUEST_SCHEMA,
        &json!({ "type": "speech.watch_runtime.status.request", "requestId": "r1" }),
    );
    accepts(
        &schemas::WATCH_LIVE_RUNTIME_INSTALL_REQUEST_SCHEMA,
        &json!({
            "type": "speech.watch_runtime.install.request",
            "requestId": "r2",
            "ownerOptIn": true,
        }),
    );
    accepts(
        &schemas::WATCH_LIVE_RUNTIME_REMOVE_REQUEST_SCHEMA,
        &json!({ "type": "speech.watch_runtime.remove.request", "requestId": "r3" }),
    );
}

#[test]
fn refuses_an_install_without_the_literal_owner_opt_in() {
    let schema = &schemas::WATCH_LIVE_RUNTIME_INSTALL_REQUEST_SCHEMA;
    let request = json!({ "type": "speech.watch_runtime.install.request", "requestId": "r2" });
    rejects(schema, &with(&request, json!({ "ownerOptIn": false })));
    rejects(schema, &request);
}

#[test]
fn keeps_the_response_strict() {
    let schema = &schemas::WATCH_LIVE_RUNTIME_RESPONSE_SCHEMA;
    let response = json!({
        "type": "speech.watch_runtime.status.response",
        "payload": {
            "requestId": "r1",
            "status": "absent",
            "version": null,
            "installedAt": null,
            "error": null,
        },
    });
    assert_eq!(parsed(schema, &response), response);
    rejects(schema, &with(&response, json!({ "extra": true })));
}
