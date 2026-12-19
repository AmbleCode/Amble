//! Counterpart of `preview_access` tests.

use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND, SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::preview_access::PREVIEW_ACCESS_STATE_SCHEMA as STATE;
use serde_json::json;

use crate::client_preview::{parsed, rejects, with};

#[test]
fn remote_preview_approval_is_closed_and_cannot_widen_an_app_only_invitation() {
    let approval = json!({
        "type": "preview.access.approve.request",
        "requestId": "request",
        "workspaceId": "notes",
        "scriptName": "web",
        "label": "Phone",
    });
    parsed(&INBOUND, &approval);
    let scope = json!({ "sourceId": "notes", "grant": "control" });
    parsed(&INBOUND, &with(&approval, json!({ "streamScope": scope })));
    for field in [
        json!({ "desktopAccess": true }),
        json!({ "permissions": ["access.manage"] }),
        json!({ "nativeScope": {} }),
        json!({ "launchPolicy": "start-or-attach" }),
        json!({ "allowBuildDownloads": true }),
        json!({ "credential": "secret" }),
        json!({ "streamScope": { "sourceId": "notes", "grant": "desktop-control" } }),
        json!({ "label": " " }),
        json!({ "workspaceId": "" }),
    ] {
        rejects(&INBOUND, &with(&approval, field));
    }
}

#[test]
fn state_and_revocation_use_correlated_additive_wire_messages() {
    parsed(
        &INBOUND,
        &json!({ "type": "preview.access.state.request", "requestId": "state" }),
    );
    parsed(
        &INBOUND,
        &json!({
            "type": "preview.access.revoke.request",
            "requestId": "revoke",
            "deviceId": "phone",
        }),
    );
    parsed(
        &OUTBOUND,
        &json!({
            "type": "preview.access.revoke.response",
            "payload": { "requestId": "revoke", "ok": true },
        }),
    );
    let state = json!({
        "remotePreview": true,
        "targets": [],
        "nativeTargets": [],
        "devices": [],
        "selections": [],
        "streamSources": [],
    });
    parsed(
        &OUTBOUND,
        &json!({
            "type": "preview.access.state.response",
            "payload": { "requestId": "state", "state": state },
        }),
    );
    rejects(&STATE, &with(&state, json!({ "credential": "secret" })));
    let sources = json!([{ "id": "notes", "targetRef": "/private" }]);
    rejects(&STATE, &with(&state, json!({ "streamSources": sources })));
}
