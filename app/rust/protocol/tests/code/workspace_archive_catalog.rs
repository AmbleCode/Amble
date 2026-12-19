//! `src/workspace-archive-catalog.test.ts`.

use amble_protocol::generated::archived_workspaces::ARCHIVED_WORKSPACE_ENTRY_SCHEMA as ENTRY;
use amble_protocol::generated::messages::{
    FETCH_WORKSPACES_REQUEST_MESSAGE_SCHEMA as REQUEST,
    FETCH_WORKSPACES_RESPONSE_MESSAGE_SCHEMA as RESPONSE,
};
use serde_json::json;

use crate::support::*;

/// TS: archive wire addition keeps active-only and old response shapes compatible
#[test]
fn old_request_and_response_shapes_stay_compatible() {
    let old = parsed(
        &REQUEST,
        &json!({
            "type": "fetch_workspaces_request", "requestId": "old",
            "filter": { "projectId": "p" },
        }),
    );
    assert!(old["filter"].get("archivedForWorkspaceId").is_none());
    let response = parsed(
        &RESPONSE,
        &json!({
            "type": "fetch_workspaces_response",
            "payload": {
                "requestId": "old", "entries": [],
                "pageInfo": { "hasMore": false, "nextCursor": null, "prevCursor": null },
            },
        }),
    );
    assert!(response["payload"].get("archivedEntries").is_none());
    assert_rejects(
        &REQUEST,
        &with(&old, json!({ "filter": { "archivedForWorkspaceId": "" } })),
    );
    assert_rejects(&REQUEST, &with(&old, json!({ "page": { "limit": 201 } })));
}

/// TS: archive metadata refuses path-bearing extras and non-archive shapes
#[test]
fn archive_metadata_refuses_paths() {
    let entry = json!({
        "id": "a", "projectId": "p", "name": "Saved work", "workspaceKind": "worktree",
        "branch": null, "archivedAt": "2026-10-10T12:00:00.000Z",
    });
    assert_unchanged(&ENTRY, &entry);
    assert_rejects(&ENTRY, &with(&entry, json!({ "cwd": "/private/a" })));
    assert_rejects(&ENTRY, &with(&entry, json!({ "archivedAt": null })));
}
