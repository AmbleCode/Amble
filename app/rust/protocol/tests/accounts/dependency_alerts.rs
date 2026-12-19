use amble_protocol::generated::dependency_alerts::*;
use serde_json::json;

use crate::{accepts, rejects, with};

#[test]
fn accepts_only_the_bounded_scoped_read_request() {
    let request = json!({
        "type": "workspace.dependency_alerts.request",
        "requestId": "r",
        "workspaceId": "w",
        "cwd": "/approved",
    });
    let schema = &DEPENDENCY_ALERTS_REQUEST_SCHEMA;
    accepts(schema, request.clone());
    rejects(
        schema,
        with(&request, json!({ "repository": "foreign/repo" })),
    );
    rejects(schema, with(&request, json!({ "action": "dismiss" })));
}

#[test]
fn rejects_arbitrary_repository_targets_and_oversized_finding_arrays() {
    let snapshot = json!({
        "repository": "https://evil.example",
        "fetchedAt": "2026-10-24T12:00:00Z",
        "limited": false,
        "alerts": [],
    });
    rejects(&DEPENDENCY_ALERTS_SNAPSHOT_SCHEMA, snapshot.clone());
    rejects(
        &DEPENDENCY_ALERTS_SNAPSHOT_SCHEMA,
        with(
            &snapshot,
            json!({ "repository": "owner/repo", "alerts": vec![json!({}); 51] }),
        ),
    );
}
