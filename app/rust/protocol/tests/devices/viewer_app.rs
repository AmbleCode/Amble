//! Counterpart of `viewer-app.test.ts`.

use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND, SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::viewer_app::{
    VIEWER_APP_REQUEST_SCHEMA as REQUEST, VIEWER_APP_RESPONSE_SCHEMA as RESPONSE,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};
use crate::direct_input::support::without;

fn request() -> Value {
    json!({
        "type": "preview.viewer-app.request",
        "requestId": "choice",
        "workspaceId": "notes",
        "operation": "select",
        "scriptName": "amble-local-publish:notes",
        "expectedScriptName": null,
    })
}

fn response() -> Value {
    json!({
        "type": "preview.viewer-app.response",
        "payload": {
            "requestId": "choice",
            "workspaceId": "notes",
            "selected": "amble-local-publish:notes",
            "targets": [{
                "workspaceId": "notes",
                "scriptName": "amble-local-publish:notes",
                "title": "Notes",
                "publishedBuild": true,
                "available": true,
            }],
        },
    })
}

#[test]
fn viewer_app_selection_is_an_additive_closed_contract_with_a_required_expected_saved_choice() {
    parsed(&INBOUND, &request());
    for invalid in [
        with(&request(), json!({ "workspaceId": "" })),
        with(&request(), json!({ "desktop": true })),
        with(&request(), json!({ "scriptName": "" })),
        without(&request(), "expectedScriptName"),
    ] {
        rejects(&REQUEST, &invalid);
    }
    parsed(&OUTBOUND, &response());
    let mut leaking = response();
    leaking["payload"]["credential"] = json!("denied");
    rejects(&RESPONSE, &leaking);
}

#[test]
fn build_versions_are_opt_in_and_carry_bounded_closed_metadata() {
    let opted = with(&request(), json!({ "includeBuildVersions": true }));
    assert_eq!(parsed(&REQUEST, &opted)["includeBuildVersions"], true);
    rejects(
        &REQUEST,
        &with(&request(), json!({ "includeBuildVersions": false })),
    );
    let mut versioned = response();
    versioned["payload"]["targets"][0]["buildVersion"] = json!({
        "appId": "notes",
        "releaseId": "fixed",
        "createdAt": "2026-10-03T10:00:00.000Z",
    });
    parsed(&RESPONSE, &versioned);
    versioned["payload"]["targets"][0]["buildVersion"]["createdAt"] = json!("invalid");
    rejects(&RESPONSE, &versioned);
}
