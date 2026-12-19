//! `src/workspace-cleanup.test.ts`.

use amble_protocol::generated::workspace_cleanup::{
    WORKSPACE_CLEANUP_CANDIDATE_SCHEMA as CANDIDATE,
    WORKSPACE_CLEANUP_INBOUND_MESSAGE_SCHEMA as INBOUND,
    WORKSPACE_CLEANUP_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
    WORKSPACE_CLEANUP_REMOVE_REQUEST_SCHEMA as REMOVE,
    WORKSPACE_CLEANUP_SCAN_REQUEST_SCHEMA as SCAN,
};
use amble_protocol::logic::code::workspace_cleanup::{
    format_workspace_cleanup_bytes as format_bytes,
    is_workspace_cleanup_candidate_selectable as selectable,
};
use serde_json::{json, Value};

use crate::support::*;

/// `WORKSPACE_CLEANUP_MAX_SELECTIONS` in the TypeScript.
const MAX_SELECTIONS: usize = 50;

fn candidate() -> Value {
    json!({
        "workspaceId": "wks_customer_a", "projectId": "prj_shop", "projectName": "Shop",
        "workspaceName": "Billing retry", "branch": "topic/billing-retry",
        "workspaceKind": "worktree", "diskRemovable": true, "tier": "ready", "blockers": [],
        "reviewNotices": [], "reasons": ["inactive", "clean", "merged-review"],
        "size": {
            "status": "measured", "bytes": 12_582_912, "bounded": false, "skippedSymlinks": 0,
        },
        "git": {
            "state": "clean", "review": "merged", "ahead": 0, "behind": 0,
            "checkedAt": "2026-10-20T12:00:00.000Z",
        },
        "agents": { "running": 0, "lastActivityAt": "2026-09-01T10:00:00.000Z" },
        "activity": { "state": "known", "activeTerminals": 0, "setupRunning": false },
        "lastActivityAt": "2026-09-01T10:00:00.000Z", "idleDays": 49,
        "createdAt": "2026-08-01T10:00:00.000Z", "fingerprint": "1|topic/billing-retry|clean|49",
    })
}

/// TS: accepts the bounded candidate and rejects paths or unknown fields
#[test]
fn candidates_reject_paths_and_unknown_fields() {
    assert_eq!(
        parsed(&CANDIDATE, &candidate())["workspaceId"],
        "wks_customer_a"
    );
    assert_rejects(
        &CANDIDATE,
        &with(&candidate(), json!({ "path": "/home/person/shop" })),
    );
    let size = json!({ "status": "measured", "bytes": -1, "bounded": false });
    assert_rejects(&CANDIDATE, &with(&candidate(), json!({ "size": size })));
}

/// TS: scan requests bound project scope and carry no client paths
#[test]
fn scans_bound_scope_and_carry_no_paths() {
    let request = json!({ "type": "workspace.cleanup.scan.request", "requestId": "r1" });
    let scoped = with(&request, json!({ "projectIds": ["prj_shop"] }));
    assert_eq!(parsed(&SCAN, &scoped)["projectIds"], json!(["prj_shop"]));
    assert_rejects(&SCAN, &with(&request, json!({ "projectIds": [] })));
    assert_rejects(
        &SCAN,
        &with(&request, json!({ "cwd": "/home/person/shop" })),
    );
}

/// TS: removal requires explicit confirmation and a bounded exact selection
#[test]
fn removal_needs_confirmation_and_a_bounded_selection() {
    let request = json!({
        "type": "workspace.cleanup.remove.request", "requestId": "r2", "confirm": true,
        "selections": [{ "workspaceId": "wks_customer_a", "fingerprint": "f1" }],
    });
    assert_eq!(
        parsed(&REMOVE, &request)["selections"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert_rejects(&REMOVE, &with(&request, json!({ "confirm": false })));
    let oversized: Vec<_> = (0..=MAX_SELECTIONS)
        .map(|index| json!({ "workspaceId": format!("wks_{index}"), "fingerprint": "f" }))
        .collect();
    assert_rejects(&REMOVE, &with(&request, json!({ "selections": oversized })));
}

/// TS: inbound and outbound unions stay closed to unrelated message types
#[test]
fn unions_stay_closed() {
    assert_accepts(
        &INBOUND,
        &json!({
            "type": "workspace.cleanup.cancel.request", "requestId": "r3",
            "targetRequestId": "r2",
        }),
    );
    assert_rejects(&INBOUND, &json!({ "type": "archive_workspace_request" }));
    assert_accepts(
        &OUTBOUND,
        &json!({
            "type": "workspace.cleanup.scan.response",
            "payload": {
                "requestId": "r1", "status": "ready", "scannedAt": "2026-10-20T12:00:00.000Z",
                "candidates": [candidate()], "errors": [], "truncated": false, "error": null,
            },
        }),
    );
    let removal = |request: &str, status: &str, code: &str, message: &str, rest: Value| {
        let result = with(
            &json!({
                "workspaceId": "wks_customer_a", "status": status, "code": code,
                "message": message, "archivedAt": null, "diskReclaimed": false,
            }),
            json!({ "blockers": rest["blockers"] }),
        );
        json!({
            "type": "workspace.cleanup.remove.response",
            "payload": {
                "requestId": request, "scannedAt": "2026-10-20T12:00:00.000Z",
                "results": [result], "summary": rest["summary"], "cancelled": false,
            },
        })
    };
    assert_accepts(
        &OUTBOUND,
        &removal(
            "r2",
            "failed",
            "WORKSPACE_CLEANUP_PROTECTED",
            "This workspace is protected while an agent is running.",
            json!({
                "blockers": ["running-agent"],
                "summary": { "removed": 0, "failed": 1, "unknown": 0 },
            }),
        ),
    );
    assert_accepts(
        &OUTBOUND,
        &removal(
            "r2b",
            "unknown",
            "WORKSPACE_CLEANUP_RESULT_UNKNOWN",
            "The host did not confirm whether this workspace was archived. Refresh before retrying.",
            json!({ "blockers": [], "summary": { "removed": 0, "failed": 0, "unknown": 1 } }),
        ),
    );
}

/// TS: previous-release clients still parse the list, which is why new reasons are gated
#[test]
fn new_reasons_are_unknown_to_previous_releases() {
    // TypeScript narrows the schema's `reasons` to the list the previous release shipped.
    let previous = ["inactive", "clean", "merged-review", "record-only"];
    let previous_reads = |input: &Value| {
        let value = parsed(&CANDIDATE, input);
        let reasons = value["reasons"].as_array().unwrap().clone();
        reasons
            .iter()
            .all(|reason| previous.contains(&reason.as_str().unwrap()))
    };
    assert_eq!(
        parsed(&CANDIDATE, &candidate())["reasons"],
        candidate()["reasons"]
    );
    assert!(previous_reads(&candidate()));
    for reason in ["bot-run", "automation-run"] {
        assert!(!previous_reads(&with(
            &candidate(),
            json!({ "reasons": [reason] })
        )));
    }
    let current = with(
        &candidate(),
        json!({ "reasons": ["bot-run", "automation-run"] }),
    );
    assert_eq!(
        parsed(&CANDIDATE, &current)["reasons"],
        json!(["bot-run", "automation-run"])
    );
}

/// TS: selectability is derived from the host verdict, never from a client tier claim
#[test]
fn selectability_follows_the_host() {
    assert!(selectable(&candidate()));
    assert!(!selectable(
        &json!({ "tier": "ready", "blockers": ["dirty-files"] })
    ));
    assert!(!selectable(&json!({ "tier": "protected", "blockers": [] })));
}

/// TS: formats apparent size without inventing precision
#[test]
fn formats_sizes() {
    for (bytes, text) in [
        (None, "Size unavailable"),
        (Some(512.0), "512 B"),
        (Some(1536.0), "1.50 KB"),
        (Some(12_582_912.0), "12.0 MB"),
        (Some(3.0 * 1024f64.powi(4)), "3.00 TB"),
        // `toFixed` rounds an exact tie up.
        (Some(1152.0), "1.13 KB"),
    ] {
        assert_eq!(format_bytes(bytes), text);
    }
}
