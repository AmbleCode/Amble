//! `src/git-stash-wire.test.ts`.

use serde_json::{json, Value};

use crate::support::*;

fn oid() -> String {
    "a".repeat(40)
}

fn index_oid() -> String {
    "b".repeat(40)
}

fn base_oid() -> String {
    "c".repeat(40)
}

fn snapshot() -> Value {
    json!({
        "workspaceId": "w", "head": oid(), "branch": "main", "stateToken": "d".repeat(64),
        "stagedCount": 0, "files": [], "branches": [], "stashes": [], "tags": [], "remotes": [],
        "inProgress": null, "history": [], "reflog": [],
    })
}

fn component(side: &str, presence: &str, from: Value, to: Value, comparison: &str) -> Value {
    json!({
        "side": side, "presence": presence,
        "basis": { "fromOid": from, "toOid": to, "comparison": comparison },
        "files": [],
    })
}

fn details() -> Value {
    json!({
        "workspaceId": "w", "oid": oid(), "membership": { "kind": "absent" }, "subject": null,
        "createdAt": null, "classification": "stash-shaped-candidate",
        "parents": {
            "baseOid": base_oid(), "indexOid": index_oid(), "workingOid": oid(),
            "untrackedOid": null,
        },
        "components": [
            component("index", "present", json!(base_oid()), json!(index_oid()), "parent"),
            component("working", "present", json!(index_oid()), json!(oid()), "parent"),
            component("untracked", "absent", Value::Null, Value::Null, "root"),
        ],
    })
}

fn wire(result: Value) -> Value {
    session(json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": result },
    }))
}

/// TS: real outbound boundary accepts immutable details and legacy snapshots without wrong-branch refinement
#[test]
fn outbound_boundary_accepts_details_and_legacy_snapshots() {
    assert_outbound(&wire(details()), true);
    assert_outbound(&wire(snapshot()), true);
}

/// TS: canonical Git wire boundary refuses inconsistent identity and extra result keys without throwing
#[test]
fn wire_boundary_refuses_inconsistent_identity_and_extra_keys() {
    let parents = with(&details()["parents"], json!({ "workingOid": base_oid() }));
    let two = details()["components"].as_array().unwrap()[..2].to_vec();
    for patch in [
        json!({ "parents": parents }),
        json!({ "components": two }),
        json!({ "unexpectedSource": "synthetic" }),
        json!({ "subject": "https://example.invalid/repo?token=synthetic" }),
    ] {
        assert_outbound(&wire(with(&details(), patch)), false);
    }
}

/// TS: Git response validation retains the outer envelope and old execution projection
#[test]
fn response_validation_retains_the_envelope() {
    assert_outbound(
        &with(&wire(details()), json!({ "type": "wrong-envelope" })),
        false,
    );
    assert_outbound(
        &session(json!({
            "type": "git.tools.execute.response",
            "payload": {
                "requestId": "r", "workspaceId": "w", "snapshot": snapshot(),
                "outcome": "completed",
            },
        })),
        true,
    );
}
