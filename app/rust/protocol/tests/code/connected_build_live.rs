//! `src/connected-build-live.test.ts`.

use amble_protocol::generated::connected_build::{
    CONNECTED_BUILD_ACTION_SCHEMA as ACTION, CONNECTED_BUILD_RESULT_SCHEMA as RESULT,
    CONNECTED_BUILD_WATCH_EVENT_SCHEMA as WATCH,
};
use serde_json::{json, Value};

use crate::support::*;

/// TS: retains exact old commit shape and requires explicit new watch opt-in
#[test]
fn old_commit_shape_and_explicit_watch_opt_in() {
    let old = json!({ "kind": "commit", "transferId": "transfer", "confirm": true });
    assert_unchanged(&ACTION, &old);
    let start = json!({ "kind": "watch-start", "snapshotId": "snapshot" });
    assert_rejects(&ACTION, &start);
    assert_accepts(&ACTION, &with(&start, json!({ "includeLiveSync": true })));
    assert_rejects(
        &ACTION,
        &json!({ "kind": "watch-ack", "watchId": "../private", "sequence": 1 }),
    );
    // Number.MAX_SAFE_INTEGER + 1
    assert_rejects(
        &ACTION,
        &json!({ "kind": "watch-ack", "watchId": "watch", "sequence": 9_007_199_254_740_992_u64 }),
    );
}

/// TS: admits only bounded scoped events and never file paths or content
#[test]
fn admits_only_bounded_scoped_events() {
    let peer = json!({ "serverId": "server", "workspaceId": "workspace", "projectId": "project" });
    let payload = json!({
        "subscriptionId": "watch", "workspaceId": "workspace", "source": peer, "target": peer,
        "sequence": 1, "state": "changed",
    });
    let event = |payload: Value| json!({ "type": "connected.build.watch", "payload": payload });
    assert_accepts(&WATCH, &event(payload.clone()));
    for patch in [
        json!({ "path": ".env" }),
        json!({ "content": "secret" }),
        json!({ "sequence": 0 }),
        json!({ "code": "raw error" }),
    ] {
        assert_rejects(&WATCH, &event(with(&payload, patch)));
    }
    assert_rejects(&RESULT, &json!({ "kind": "cancelled", "sequence": 1 }));
}
