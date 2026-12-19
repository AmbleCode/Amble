//! `src/git-tools.test.ts`.

use amble_protocol::generated::git_replay::{
    GIT_CONFLICT_VERSIONS_SCHEMA as VERSIONS, GIT_REPLAY_STATE_SCHEMA as REPLAY_STATE,
};
use amble_protocol::generated::git_tools::{
    GIT_TOOLS_COMMIT_FILE_DIFF_SCHEMA as FILE_DIFF, GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST,
    GIT_TOOLS_OPERATION_SCHEMA as OPERATION, GIT_TOOLS_PATH_SCHEMA as PATH,
    GIT_TOOLS_QUERY_SCHEMA as QUERY, GIT_TOOLS_REF_SCHEMA as REF,
    GIT_TOOLS_SNAPSHOT_SCHEMA as SNAPSHOT,
};
use serde_json::{json, Value};

use crate::support::*;

/// TS: managed replay actions require exact typed source/operation guards and explicit discard
#[test]
fn replay_actions_require_typed_guards() {
    let guard = json!({
        "planId": "plan", "revision": "a".repeat(64), "operationId": "operation",
        "operationRevision": "b".repeat(64),
    });
    assert_accepts(
        &OPERATION,
        &with(&guard, json!({ "kind": "replayAbort", "confirm": true })),
    );
    let revision = &guard["revision"];
    for operation in [
        json!({ "kind": "replayAbort", "planId": "plan", "revision": revision, "confirm": true }),
        json!({ "kind": "replayDiscard", "planId": "plan", "revision": revision }),
        json!({
            "kind": "replayStart", "planId": "plan", "revision": revision, "confirm": true,
            "editor": "evil",
        }),
        json!({
            "kind": "replayPlanSave", "previewId": "preview", "previewToken": "a".repeat(64),
            "steps": [{ "kind": "exec", "commitId": "a".repeat(64), "script": "evil" }],
        }),
    ] {
        assert_rejects(&OPERATION, &operation);
    }
}

/// TS: replay phase/runtime/retention and conflict absence are explicit contract values
#[test]
fn replay_state_and_conflict_absence_are_explicit() {
    let state = json!({
        "workspaceId": "w", "managed": false, "phase": "none", "operation": null, "head": null,
        "allowedActions": [], "blockedActions": [],
        "runtime": { "available": false, "kind": "unavailable", "reasonCode": "EDITOR_UNAVAILABLE" },
        "savedPlans": [],
        "retention": { "maxPlans": 32, "maxJournalBytes": 1048576, "clearRequired": true },
    });
    assert_eq!(parsed(&REPLAY_STATE, &state)["runtime"]["available"], false);
    let sides: Vec<_> = ["base", "ours", "theirs"]
        .iter()
        .enumerate()
        .map(|(index, side)| {
            json!({
                "versionId": "b".repeat(64), "side": side, "stage": (index + 1).to_string(),
                "kind": "absent",
            })
        })
        .collect();
    let versions = json!({
        "workspaceId": "w", "path": "a.txt", "conflictToken": "a".repeat(64),
        "fileRevision": null, "operation": "merge",
        "labels": { "base": "base", "ours": "ours", "theirs": "theirs" }, "versions": sides,
    });
    let value = parsed(&VERSIONS, &versions);
    assert!(value["versions"]
        .as_array()
        .unwrap()
        .iter()
        .all(|version| version.get("text").is_none()));
}

/// TS: rejects unsafe path %s
#[test]
fn rejects_unsafe_paths() {
    for value in [
        "../x",
        "/x",
        "C:/x",
        "a/../x",
        ".git/config",
        "a/.git/config",
        "a\\b",
        "a\0b",
        "a//b",
        "./a",
    ] {
        assert_rejects(&PATH, &json!(value));
    }
}

/// TS: rejects unsafe ref %s
#[test]
fn rejects_unsafe_refs() {
    for value in [
        "--upload-pack=evil",
        "a..b",
        "a.lock",
        ".hidden",
        "a/.hidden",
        "a//b",
        "a@{1}",
        "a\nb",
        "a:",
        "a/",
    ] {
        assert_rejects(&REF, &json!(value));
    }
}

/// TS: allowlists typed operations, requires destructive confirmation and source pins
#[test]
fn operations_are_allowlisted_and_confirmed() {
    for operation in [
        json!({ "kind": "shell", "argv": ["status"] }),
        json!({ "kind": "reset", "ref": "HEAD", "mode": "hard" }),
        json!({ "kind": "stage", "paths": ["ok"], "argv": ["--all"] }),
        json!({ "kind": "commit", "summary": "bad\nsummary" }),
    ] {
        assert_rejects(&OPERATION, &operation);
    }
    assert_rejects(
        &REQUEST,
        &json!({
            "type": "git.tools.execute.request", "requestId": "r", "workspaceId": "w",
            "operation": { "kind": "commit", "summary": "hello" },
        }),
    );
}

fn remote_add(url: &str) -> Value {
    json!({ "kind": "remoteAdd", "name": "origin", "url": url })
}

/// TS: rejects privileged remote %s
#[test]
fn rejects_privileged_remotes() {
    for url in [
        "https://user:secret@example.com/a.git",
        "https://user@example.com/a.git",
        "file:///tmp/repo",
        "ext::evil",
        "https://example.com/a?token=secret",
    ] {
        assert_rejects(&OPERATION, &remote_add(url));
    }
}

/// TS: accepts normal file selection and credential-free remotes
#[test]
fn accepts_file_selection_and_credential_free_remotes() {
    let stage = json!({ "kind": "stage", "paths": ["src/a.ts", "a space.txt", "--file"] });
    assert_eq!(parsed(&OPERATION, &stage)["kind"], "stage");
    assert_accepts(&OPERATION, &remote_add("git@example.com:owner/repo.git"));
}

/// TS: merge replay requires bounded explicit positive mainline
#[test]
fn merge_replay_requires_a_bounded_mainline() {
    for mainline in [json!(0), json!(-1), json!(65), json!(1.5), json!("1")] {
        assert_rejects(
            &OPERATION,
            &json!({ "kind": "cherryPick", "ref": "main", "mainline": mainline }),
        );
    }
    assert_unchanged(
        &OPERATION,
        &json!({ "kind": "revert", "ref": "main", "mainline": 2 }),
    );
}

/// TS: network authority projection is optional and never inferred from a missing field
#[test]
fn network_authority_is_never_inferred() {
    let snapshot = json!({
        "workspaceId": "w", "head": null, "branch": null, "stateToken": "a".repeat(64),
        "stagedCount": 0, "files": [], "branches": [], "stashes": [], "tags": [], "remotes": [],
        "history": [], "reflog": [], "inProgress": null,
    });
    assert!(parsed(&SNAPSHOT, &snapshot)
        .get("canManageNetwork")
        .is_none());
    let managing = with(&snapshot, json!({ "canManageNetwork": true }));
    assert_eq!(parsed(&SNAPSHOT, &managing)["canManageNetwork"], true);
    assert_rejects(
        &SNAPSHOT,
        &with(&snapshot, json!({ "canManageNetwork": "true" })),
    );
}

/// TS: line selections accept only host IDs and exact tokens; discard requires confirmation
#[test]
fn line_selections_accept_only_host_ids() {
    let selection = json!({
        "path": "a.txt", "lineIds": ["a".repeat(64)], "diffToken": "b".repeat(64),
    });
    let of = |kind: &str| with(&selection, json!({ "kind": kind }));
    for kind in ["stageLines", "unstageLines"] {
        assert_accepts(&OPERATION, &of(kind));
    }
    for kind in ["discardLines", "discardFile"] {
        assert_rejects(
            &OPERATION,
            &json!({ "kind": kind, "path": "a.txt", "diffToken": selection["diffToken"] }),
        );
    }
    assert_accepts(
        &OPERATION,
        &with(&of("discardLines"), json!({ "confirm": true })),
    );
    assert_rejects(
        &OPERATION,
        &with(&of("stageLines"), json!({ "patch": "arbitrary" })),
    );
    assert_rejects(
        &OPERATION,
        &with(&of("stageLines"), json!({ "lineIds": [] })),
    );
}

/// TS: bounded repository reads never accept command/editor payloads or oversized pages
#[test]
fn repository_reads_are_bounded() {
    assert_accepts(
        &QUERY,
        &json!({ "kind": "history", "path": "a.txt", "followRenames": true, "limit": 100 }),
    );
    for query in [
        json!({ "kind": "blame", "path": "a.txt", "count": 201 }),
        json!({ "kind": "history", "limit": 101 }),
        json!({ "kind": "compare", "base": "main", "head": "feature", "argv": ["--all"] }),
        json!({ "kind": "history", "cursor": "x".repeat(2049) }),
        json!({ "kind": "commitFiles", "oid": "main" }),
        json!({ "kind": "commitFileDiff", "oid": "a".repeat(40), "parent": 0, "path": "a.txt" }),
    ] {
        assert_rejects(&QUERY, &query);
    }
    assert_accepts(
        &QUERY,
        &json!({ "kind": "commitFiles", "oid": "a".repeat(40), "parent": 2 }),
    );
}

/// TS: commit file detail reuses canonical structured diff validation
#[test]
fn commit_file_detail_reuses_diff_validation() {
    let basis = json!({
        "workspaceId": "w", "oid": "a".repeat(40), "parents": [], "parentOid": null,
        "parentIndex": null, "comparison": "root", "path": "a.txt", "text": "diff",
    });
    assert_accepts(&FILE_DIFF, &basis);
    assert_accepts(&FILE_DIFF, &with(&basis, json!({ "file": null })));
    let file = json!({
        "path": "a.txt", "isNew": true, "isDeleted": false, "additions": 1, "deletions": 0,
        "hunks": [{
            "oldStart": 0, "oldCount": 0, "newStart": 1, "newCount": 1,
            "lines": [{ "type": "add", "content": "root", "tokens": [{ "text": "root", "style": null }] }],
        }],
    });
    let detailed = with(&basis, json!({ "file": file }));
    assert_eq!(parsed(&FILE_DIFF, &detailed)["file"], file);
    let broken = with(&file, json!({ "hunks": [{}] }));
    assert_rejects(&FILE_DIFF, &with(&basis, json!({ "file": broken })));
}
