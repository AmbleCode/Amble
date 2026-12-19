//! `src/git-stash.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST, GIT_TOOLS_EXECUTE_RESPONSE_SCHEMA as EXECUTED,
    GIT_TOOLS_OPERATION_SCHEMA as OPERATION, GIT_TOOLS_QUERY_SCHEMA as QUERY,
    GIT_TOOLS_READ_RESPONSE_SCHEMA as READ, GIT_TOOLS_STASH_DETAILS_SCHEMA as DETAILS,
    GIT_TOOLS_STASH_FILE_DIFF_SCHEMA as FILE_DIFF, GIT_TOOLS_STASH_MEMBERSHIP_SCHEMA as MEMBERSHIP,
    GIT_TOOLS_STASH_RECOVERY_CANDIDATES_SCHEMA as CANDIDATES,
};
use amble_protocol::generated::messages::SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO;
use serde_json::{json, Value};

use crate::support::*;

fn oid() -> String {
    "a".repeat(40)
}

fn base_oid() -> String {
    "b".repeat(40)
}

fn index_oid() -> String {
    "c".repeat(40)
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

fn snapshot() -> Value {
    json!({
        "workspaceId": "w", "head": oid(), "branch": "main", "stateToken": "b".repeat(64),
        "stagedCount": 0, "files": [], "branches": [], "stashes": [], "tags": [], "remotes": [],
        "inProgress": null, "history": [], "reflog": [],
    })
}

fn candidate() -> Value {
    json!({
        "candidateId": "candidate", "oid": oid(), "subject": null, "createdAt": null,
        "classification": "stash-shaped-candidate",
    })
}

fn page() -> Value {
    json!({
        "workspaceId": "w", "entries": [candidate()], "scanToken": "opaque",
        "expiresAtMs": 1791507000000_u64, "coverage": "partial", "stoppedBy": "candidate-limit",
        "scannedCount": 3, "nextCursor": "cursor",
    })
}

/// TS: stash identity queries and confirmed recovery are bounded, strict and independently typed
#[test]
fn stash_queries_and_recovery_are_bounded_and_strict() {
    let query = |length| json!({ "kind": "stashDetails", "oid": "a".repeat(length) });
    for length in [40, 64] {
        assert_accepts(&QUERY, &query(length));
    }
    for length in [0, 39, 41, 63, 65] {
        assert_rejects(&QUERY, &query(length));
    }
    let listing = json!({
        "kind": "stashRecoveryCandidates", "limit": 100, "cursor": "x".repeat(2048),
    });
    assert_eq!(parsed(&QUERY, &listing)["limit"], 100);
    for query in [
        json!({ "kind": "stashRecoveryCandidates", "limit": 101 }),
        json!({ "kind": "stashRecoveryCandidates", "cursor": "" }),
        json!({ "kind": "stashRecoveryCandidates", "cursor": "x".repeat(2049) }),
        json!({ "kind": "stashRecoveryCandidates", "scanKind": "all" }),
        json!({ "kind": "stashFileDiff", "oid": oid(), "side": "working", "path": "../outside" }),
        json!({ "kind": "stashDetails", "oid": oid(), "index": 0 }),
    ] {
        assert_rejects(&QUERY, &query);
    }
    let operation = json!({
        "kind": "stashRecover", "candidateId": "c".repeat(160), "scanToken": "s".repeat(2048),
        "confirm": true,
    });
    let request = json!({
        "type": "git.tools.execute.request", "requestId": "r", "workspaceId": "w",
        "operation": operation, "expectedHead": oid(), "expectedState": snapshot()["stateToken"],
    });
    assert_eq!(parsed(&REQUEST, &request)["operation"], operation);
    for patch in [
        json!({ "confirm": false }),
        json!({ "candidateId": "" }),
        json!({ "candidateId": "c".repeat(161) }),
        json!({ "scanToken": "s".repeat(2049) }),
        json!({ "restoreIndex": true }),
        json!({ "apply": true }),
    ] {
        assert_rejects(&OPERATION, &with(&operation, patch));
    }
}

/// TS: membership never invents an index for absent or ambiguous objects
#[test]
fn membership_never_invents_an_index() {
    assert_unchanged(&MEMBERSHIP, &json!({ "kind": "absent" }));
    let ambiguous = json!({ "kind": "ambiguous", "indices": [2, 7] });
    assert_eq!(parsed(&MEMBERSHIP, &ambiguous)["indices"], json!([2, 7]));
    for invalid in [
        json!({ "kind": "absent", "index": 0 }),
        json!({ "kind": "ambiguous", "indices": [2] }),
        json!({ "kind": "ambiguous", "indices": [2, 2] }),
        json!({ "kind": "listed", "index": -1 }),
        json!({ "kind": "listed", "index": 0.5 }),
    ] {
        assert_rejects(&MEMBERSHIP, &invalid);
    }
}

/// TS: legacy control rejection and safe Unicode paths remain unchanged by the guard refactor
#[test]
fn control_characters_are_refused_and_unicode_paths_kept() {
    let diff = |path: String| json!({ "kind": "stashFileDiff", "oid": oid(), "side": "working", "path": path });
    for code in 0..32_u8 {
        let control = char::from(code);
        assert_rejects(&QUERY, &diff(format!("safe{control}.ts")));
        assert_rejects(
            &OPERATION,
            &json!({ "kind": "stashCreate", "message": format!("safe{control}") }),
        );
    }
    assert_accepts(&QUERY, &diff("Unicode/\u{394}-\u{1f600}.ts".to_owned()));
    let commit = |summary: &str| json!({ "kind": "commit", "summary": summary });
    assert_accepts(&OPERATION, &commit("Preserved\tspacing"));
    for summary in ["bad\0summary", "bad\rsummary", "bad\nsummary"] {
        assert_rejects(&OPERATION, &commit(summary));
    }
}

/// TS: exact parent bases distinguish absent untracked content from present unchanged content
#[test]
fn parent_bases_distinguish_absent_from_unchanged_untracked_content() {
    assert_eq!(
        parsed(&DETAILS, &details())["components"][2]["presence"],
        "absent"
    );
    let untracked = "d".repeat(40);
    let mut present = details();
    present["parents"]["untrackedOid"] = json!(untracked);
    present["components"][2] = component(
        "untracked",
        "present",
        Value::Null,
        json!(untracked),
        "root",
    );
    assert_eq!(
        parsed(&DETAILS, &present)["components"][2]["presence"],
        "present"
    );
    let mut duplicate = details();
    duplicate["components"][2] = duplicate["components"][0].clone();
    let mut wrong_basis = details();
    wrong_basis["components"][1]["basis"]["fromOid"] = json!(base_oid());
    let mut wrong_identity = details();
    wrong_identity["parents"]["workingOid"] = json!(base_oid());
    let mut missing = details();
    missing["components"].as_array_mut().unwrap().pop();
    for invalid in [duplicate, wrong_basis, wrong_identity, missing] {
        assert_rejects(&DETAILS, &invalid);
    }
}

/// TS: metadata retains nullable facts and refuses control text or raw URL credentials
#[test]
fn metadata_refuses_control_text_and_url_credentials() {
    let dated = with(
        &details(),
        json!({ "createdAt": "2026-10-08T22:00:00.000Z", "subject": "Real subject" }),
    );
    assert!(!parsed(&DETAILS, &dated)["createdAt"].is_null());
    for subject in [
        "x".repeat(4097).as_str(),
        "secret\nsubject",
        "https://user:password@example.invalid/repo",
        "https://example.invalid/repo?token=synthetic",
        "https://example.invalid/repo#credential=synthetic",
        "ssh://example.invalid/repo?password=synthetic",
    ] {
        assert_rejects(&DETAILS, &with(&details(), json!({ "subject": subject })));
    }
    assert_rejects(
        &DETAILS,
        &with(&details(), json!({ "createdAt": "unknown" })),
    );
}

/// TS: immutable diff keeps canonical parsed paths and truthful absent/binary facts
#[test]
fn immutable_diff_keeps_canonical_paths() {
    let diff = json!({
        "workspaceId": "w", "oid": oid(), "side": "working", "path": "safe.ts",
        "originalPath": "old.ts",
        "basis": { "fromOid": index_oid(), "toOid": oid(), "comparison": "parent" },
        "text": "", "binary": null, "file": null,
    });
    assert!(parsed(&FILE_DIFF, &diff)["binary"].is_null());
    let file = json!({
        "path": "safe.ts", "oldPath": "old.ts", "isNew": false, "isDeleted": false,
        "additions": 0, "deletions": 0, "hunks": [],
    });
    let detailed = with(&diff, json!({ "file": file }));
    assert_eq!(parsed(&FILE_DIFF, &detailed)["file"]["oldPath"], "old.ts");
    for patch in [
        json!({ "basis": with(&diff["basis"], json!({ "toOid": base_oid() })) }),
        json!({ "file": with(&file, json!({ "path": "other.ts" })) }),
        json!({ "file": with(&file, json!({ "oldPath": "wrong.ts" })) }),
        json!({ "basis": { "fromOid": null, "toOid": oid(), "comparison": "root" } }),
        json!({
            "side": "untracked",
            "basis": { "fromOid": null, "toOid": null, "comparison": "root" },
        }),
    ] {
        assert_rejects(&FILE_DIFF, &with(&diff, patch));
    }
}

/// TS: bounded scanning cannot masquerade as complete or fabricate work counts
#[test]
fn bounded_scanning_cannot_masquerade_as_complete() {
    assert_eq!(parsed(&CANDIDATES, &page())["coverage"], "partial");
    let complete = with(
        &page(),
        json!({ "coverage": "complete", "stoppedBy": "end", "nextCursor": UNDEFINED }),
    );
    assert_eq!(parsed(&CANDIDATES, &complete)["coverage"], "complete");
    for patch in [
        json!({ "coverage": "complete" }),
        json!({ "stoppedBy": "end" }),
        json!({ "scannedCount": 0 }),
        json!({ "entries": [candidate(), candidate()] }),
        json!({ "expiresAtMs": -1 }),
        json!({ "scanToken": "" }),
    ] {
        assert_rejects(&CANDIDATES, &with(&page(), patch));
    }
}

/// TS: capability additions preserve old host omissions and independently supported families
#[test]
#[ignore = "needs messages.transform.c9e215dc1f, ported with the messages domain"]
fn capability_additions_preserve_old_host_omissions() {
    let old =
        json!({ "status": "server_info", "serverId": "host", "features": { "gitTools": true } });
    assert!(parsed(&SERVER_INFO, &old)["features"]
        .get("gitToolsStashDetails")
        .is_none());
    let recovering = with(
        &old,
        json!({ "features": { "gitTools": true, "gitToolsStashRecovery": true } }),
    );
    assert_eq!(
        parsed(&SERVER_INFO, &recovering)["features"]["gitToolsStashRecovery"],
        true
    );
}

/// TS: old execute shapes remain valid while guarded recovery carries explicit identity
#[test]
fn old_execute_shapes_remain_valid() {
    let payload = json!({
        "requestId": "r", "workspaceId": "w", "snapshot": snapshot(), "outcome": "completed",
    });
    let response =
        |payload: &Value| json!({ "type": "git.tools.execute.response", "payload": payload });
    assert_eq!(parsed(&EXECUTED, &response(&payload))["payload"], payload);
    let recovery = json!({
        "oid": oid(), "membership": { "kind": "listed", "index": 0 }, "effect": "stored",
    });
    let current = with(&payload, json!({ "stashRecovery": recovery }));
    assert_eq!(
        parsed(&EXECUTED, &response(&current))["payload"]["stashRecovery"],
        recovery
    );
    // TypeScript omits `stashRecovery` from the payload schema to stand for an older reader. That
    // schema does not know the key, so the same reader is the payload schema and an unknown key.
    let unknown = with(&payload, json!({ "laterAddition": recovery }));
    assert_eq!(parsed(&EXECUTED, &response(&unknown))["payload"], payload);
    let impossible = with(&recovery, json!({ "membership": { "kind": "absent" } }));
    let refused = with(&current, json!({ "stashRecovery": impossible }));
    assert_rejects(&EXECUTED, &response(&refused));
    let read = json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": details() },
    });
    assert_eq!(parsed(&READ, &read)["payload"]["result"]["oid"], oid());
}
