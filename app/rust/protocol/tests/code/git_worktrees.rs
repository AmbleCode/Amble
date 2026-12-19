//! `src/git-worktrees.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST, GIT_TOOLS_OPERATION_SCHEMA as OPERATION,
    GIT_TOOLS_QUERY_SCHEMA as QUERY, GIT_TOOLS_WORKTREES_DETAILS_SCHEMA as DETAILS,
};
use serde_json::{json, Value};

use crate::support::*;

fn oid() -> String {
    "a".repeat(40)
}

fn token() -> String {
    "b".repeat(64)
}

fn row() -> Value {
    json!({
        "workspaceId": "registered-target", "worktreeId": "host-issued-target",
        "name": "Work in progress", "kind": "linked", "branch": "refs/heads/caf\u{e9}+one",
        "head": oid(), "managed": true, "locked": false, "prunable": false, "missing": false,
        "dirty": true,
    })
}

fn page() -> Value {
    json!({
        "workspaceId": "source-workspace", "coverage": "registered-and-admitted",
        "omittedExternal": true, "totalCount": 1, "rows": [row()], "worktreesToken": token(),
    })
}

fn page_of(row: &Value) -> Value {
    with(&page(), json!({ "rows": [row] }))
}

/// TS: registered identities remain distinct even when they share one physical worktree
#[test]
fn registered_identities_remain_distinct() {
    let second = with(&row(), json!({ "workspaceId": "second-registration" }));
    let shared = with(&page(), json!({ "totalCount": 2, "rows": [row(), second] }));
    assert_unchanged(&DETAILS, &shared);
    assert_rejects(&DETAILS, &with(&shared, json!({ "rows": [row(), row()] })));
    assert_rejects(&DETAILS, &with(&shared, json!({ "totalCount": 1 })));
}

/// TS: missing and detached observations retain explicit unavailable status without private paths
#[test]
fn missing_and_detached_observations_stay_explicit() {
    let missing = with(
        &row(),
        json!({ "missing": true, "dirty": null, "branch": null, "head": null }),
    );
    assert_eq!(parsed(&DETAILS, &page_of(&missing))["rows"][0], missing);
    let unknown = with(&row(), json!({ "dirty": null, "branch": null }));
    assert!(parsed(&DETAILS, &page_of(&unknown))["rows"][0]["dirty"].is_null());
    for invalid in [
        with(&missing, json!({ "dirty": false })),
        with(&row(), json!({ "path": "/unapproved/target" })),
        with(&row(), json!({ "lockReason": "/private/reason" })),
        with(&row(), json!({ "branch": "refs/remotes/origin/main" })),
        with(&row(), json!({ "head": "a".repeat(41) })),
    ] {
        assert_rejects(&DETAILS, &page_of(&invalid));
    }
}

/// TS: worktree pages and cursors are bounded and do not imply complete Git discovery
#[test]
fn pages_and_cursors_are_bounded() {
    assert_unchanged(
        &QUERY,
        &json!({ "kind": "worktreesDetails", "limit": 100, "cursor": token() }),
    );
    for query in [
        json!({ "kind": "worktreesDetails", "limit": 0 }),
        json!({ "kind": "worktreesDetails", "limit": 101 }),
        json!({ "kind": "worktreesDetails", "cursor": "" }),
        json!({ "kind": "worktreesDetails", "cursor": "a".repeat(2049) }),
        json!({ "kind": "worktreesDetails", "path": "/arbitrary" }),
    ] {
        assert_rejects(&QUERY, &query);
    }
    let many: Vec<_> = (0..101)
        .map(|index| with(&row(), json!({ "workspaceId": format!("w{index}") })))
        .collect();
    for patch in [
        json!({ "totalCount": 1001 }),
        json!({ "coverage": "all-worktrees" }),
        json!({ "worktreesToken": "" }),
        json!({ "rows": many, "totalCount": 101 }),
    ] {
        assert_rejects(&DETAILS, &with(&page(), patch));
    }
}

/// TS: lock effects require host selection and existing outer guards, never caller paths or reasons
#[test]
fn lock_effects_require_host_selection_and_guards() {
    let lock = json!({
        "kind": "worktreeLock", "worktreeId": "host-issued-target", "worktreesToken": token(),
    });
    let request = json!({
        "type": "git.tools.execute.request", "requestId": "request",
        "workspaceId": "source-workspace", "operation": lock, "expectedHead": oid(),
        "expectedState": token(),
    });
    assert_unchanged(&REQUEST, &request);
    let unlock = with(&lock, json!({ "kind": "worktreeUnlock", "confirm": true }));
    assert_eq!(parsed(&OPERATION, &unlock)["confirm"], true);
    for patch in [
        json!({ "worktreesToken": UNDEFINED }),
        json!({ "worktreeId": "" }),
        json!({ "path": "/arbitrary" }),
        json!({ "reason": "caller-selected" }),
        json!({ "kind": "worktreeUnlock" }),
        json!({ "kind": "worktreeUnlock", "confirm": false }),
    ] {
        assert_rejects(&OPERATION, &with(&lock, patch));
    }
    for key in ["expectedState", "expectedHead"] {
        let mut value = request.clone();
        value.as_object_mut().unwrap().shift_remove(key);
        assert_rejects(&REQUEST, &value);
    }
}

/// TS: actual outbound Git boundary validates registered-worktree pages and refuses injected facts
#[test]
fn outbound_boundary_validates_worktree_pages() {
    let wire = |result: Value| {
        session(json!({
            "type": "git.tools.read.response",
            "payload": {
                "requestId": "read", "workspaceId": "source-workspace", "result": result,
            },
        }))
    };
    assert_outbound(&wire(page()), true);
    for patch in [
        json!({ "externalPaths": ["/unapproved"] }),
        json!({ "rows": [with(&row(), json!({ "missing": true }))] }),
        json!({ "rows": [with(&row(), json!({ "branch": "refs/heads/main~1" }))] }),
    ] {
        assert_outbound(&wire(with(&page(), patch)), false);
    }
    assert_outbound(&with(&wire(page()), json!({ "type": "other" })), false);
}
