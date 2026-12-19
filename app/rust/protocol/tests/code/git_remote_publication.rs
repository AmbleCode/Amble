//! `src/git-remote-publication.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST, GIT_TOOLS_QUERY_SCHEMA as QUERY,
    GIT_TOOLS_REMOTE_PUBLICATION_RESULT_SCHEMA as RESULT,
    GIT_TOOLS_REMOTE_PUBLICATION_SCHEMA as PREVIEW,
};
use amble_protocol::generated::messages::SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO;
use serde_json::{json, Value};

use crate::support::*;

const TAG: &str = "refs/tags/caf\u{e9}+one";

/// TS: optional tag-only negotiation accepts previous-peer absence and preserves the broader gate
#[test]
#[ignore = "needs messages.transform.c9e215dc1f, ported with the messages domain"]
fn tag_only_negotiation_accepts_previous_peers() {
    let info = |features: Value| json!({ "status": "server_info", "serverId": "host", "features": features });
    let old = parsed(&SERVER_INFO, &info(json!({ "gitTools": true })));
    assert!(old["features"].get("gitToolsTagPublication").is_none());
    let candidate = parsed(
        &SERVER_INFO,
        &info(json!({
            "gitTools": true, "gitToolsTagPublication": true, "gitToolsRemotePublication": false,
        })),
    );
    assert_eq!(candidate["features"]["gitToolsTagPublication"], true);
    assert_eq!(candidate["features"]["gitToolsRemotePublication"], false);
}

fn tag_oid() -> String {
    "a".repeat(40)
}

fn other_oid() -> String {
    "b".repeat(40)
}

fn preview() -> Value {
    json!({
        "workspaceId": "w", "remote": "origin", "action": "tagPublish", "ref": TAG,
        "localOid": tag_oid(), "remoteOid": null, "reviewToken": "opaque-review",
        "expiresAt": "2026-10-09T09:00:00.000Z", "eligibility": "ready",
    })
}

fn result() -> Value {
    json!({
        "workspaceId": "w", "remote": "origin", "action": "tagPublish", "ref": TAG,
        "localOid": tag_oid(), "selectedRemoteOid": null, "remoteOid": tag_oid(),
        "effect": "published",
    })
}

fn wire(value: Value) -> Value {
    session(json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": value },
    }))
}

fn execute_wire(value: Value) -> Value {
    let snapshot = json!({
        "workspaceId": "w", "head": other_oid(), "branch": "main", "stateToken": "c".repeat(64),
        "stagedCount": 0, "files": [], "branches": [], "stashes": [], "tags": [], "remotes": [],
        "inProgress": null, "history": [], "reflog": [],
    });
    session(json!({
        "type": "git.tools.execute.response",
        "payload": {
            "requestId": "r", "workspaceId": "w", "snapshot": snapshot, "outcome": "completed",
            "remotePublication": value,
        },
    }))
}

fn request(operation: Value) -> Value {
    json!({
        "type": "git.tools.execute.request", "requestId": "r", "workspaceId": "w",
        "expectedHead": other_oid(), "expectedState": "c".repeat(64), "operation": operation,
    })
}

fn publish() -> Value {
    json!({
        "kind": "tagPublish", "remote": "origin", "ref": TAG, "localOid": tag_oid(),
        "reviewToken": "opaque-review", "confirm": true,
    })
}

/// TS: publication preview reports exact tag objects and distinct existing remote facts through outbound validation
#[test]
fn preview_reports_exact_tag_objects_and_remote_facts() {
    for changes in [
        json!({}),
        json!({ "remoteOid": tag_oid(), "eligibility": "already-published" }),
        json!({ "remoteOid": other_oid(), "eligibility": "remote-tag-exists" }),
        json!({
            "action": "remoteBranchDelete", "ref": "refs/heads/caf\u{e9}+one", "localOid": null,
            "remoteOid": other_oid(),
        }),
        json!({
            "action": "remoteBranchDelete", "ref": "refs/heads/-flag", "localOid": null,
            "eligibility": "remote-branch-absent",
        }),
    ] {
        let value = with(&preview(), changes);
        assert_unchanged(&PREVIEW, &value);
        assert_outbound(&wire(value), true);
    }
}

/// TS: preview refuses contradictory eligibility, namespace, object identity and private metadata
#[test]
fn preview_refuses_contradictions_and_private_metadata() {
    for changes in [
        json!({ "localOid": null }),
        json!({ "localOid": "a".repeat(41) }),
        json!({ "remoteOid": "b".repeat(63) }),
        json!({ "ref": "refs/heads/topic" }),
        json!({ "ref": "refs/tags/topic@{1}" }),
        json!({ "remoteOid": tag_oid() }),
        json!({ "remoteOid": other_oid(), "eligibility": "already-published" }),
        json!({ "eligibility": "remote-branch-absent" }),
        json!({ "reviewToken": "x".repeat(161) }),
        json!({ "expiresAt": "tomorrow" }),
        json!({ "remote": "--all" }),
        json!({ "url": "private" }),
        json!({ "config": {} }),
        json!({ "action": "remoteBranchDelete", "ref": "refs/heads/topic", "localOid": null }),
    ] {
        let value = with(&preview(), changes);
        assert_rejects(&PREVIEW, &value);
        assert_outbound(&wire(value), false);
    }
}

/// TS: completed effects distinguish reviewed pre-effect OID from observed post-effect OID
#[test]
fn completed_effects_distinguish_before_and_after() {
    for changes in [
        json!({}),
        json!({ "effect": "already-published", "selectedRemoteOid": tag_oid() }),
        json!({
            "action": "remoteBranchDelete", "ref": "refs/heads/topic+one", "localOid": null,
            "selectedRemoteOid": other_oid(), "remoteOid": null, "effect": "deleted",
        }),
        json!({ "localOid": "d".repeat(64), "remoteOid": "d".repeat(64) }),
    ] {
        let value = with(&result(), changes);
        assert_unchanged(&RESULT, &value);
        assert_outbound(&execute_wire(value), true);
    }
}

/// TS: completed publication cannot imply overwrite, hide a deletion lease or retain private preview fields
#[test]
fn completed_publication_cannot_imply_overwrite() {
    let deletion = with(
        &result(),
        json!({
            "action": "remoteBranchDelete", "ref": "refs/heads/topic", "localOid": null,
            "selectedRemoteOid": other_oid(), "remoteOid": null, "effect": "deleted",
        }),
    );
    let published = [
        json!({ "selectedRemoteOid": other_oid() }),
        json!({ "remoteOid": other_oid() }),
        json!({ "localOid": null }),
        json!({ "effect": "already-published" }),
        json!({ "ref": "refs/heads/topic" }),
        json!({ "reviewToken": "private" }),
        json!({ "expiresAt": preview()["expiresAt"] }),
        json!({ "eligibility": "ready" }),
    ]
    .map(|changes| with(&result(), changes));
    let deleted = [
        json!({ "selectedRemoteOid": null }),
        json!({ "remoteOid": other_oid() }),
        json!({ "localOid": tag_oid() }),
        json!({ "ref": "refs/tags/topic" }),
        json!({ "action": "tagPublish" }),
    ]
    .map(|changes| with(&deletion, changes));
    for value in published.into_iter().chain(deleted) {
        assert_rejects(&RESULT, &value);
        assert_outbound(&execute_wire(value), false);
    }
}

/// TS: remote preview and effects use fixed namespaces, exact OIDs, confirmation and mandatory outer guards
#[test]
fn preview_and_effects_use_fixed_namespaces_and_guards() {
    let query = |action: &str, name: &str| {
        json!({
            "kind": "remotePublicationPreview", "remote": "origin", "action": action, "ref": name,
        })
    };
    assert_accepts(&QUERY, &query("tagPublish", TAG));
    assert_accepts(&QUERY, &query("remoteBranchDelete", "refs/heads/-flag"));
    for change in [
        json!({ "action": "fetch" }),
        json!({ "ref": "HEAD" }),
        json!({ "ref": "refs/heads/topic" }),
        json!({ "url": "private" }),
    ] {
        let base = query("tagPublish", "refs/tags/topic");
        assert_rejects(&QUERY, &with(&base, change));
    }
    assert_accepts(&REQUEST, &request(publish()));
    assert_accepts(
        &REQUEST,
        &request(json!({
            "kind": "remoteBranchDelete", "remote": "origin", "ref": "refs/heads/topic",
            "remoteOid": other_oid(), "reviewToken": "opaque", "confirm": true,
        })),
    );
    for changes in [
        json!({ "confirm": false }),
        json!({ "localOid": "HEAD" }),
        json!({ "reviewToken": "" }),
        json!({ "ref": "refs/heads/topic" }),
        json!({ "force": true }),
        json!({ "remote": "https://host/repo" }),
    ] {
        assert_rejects(&REQUEST, &request(with(&publish(), changes)));
    }
    for key in ["expectedHead", "expectedState"] {
        let mut value = request(publish());
        value.as_object_mut().unwrap().shift_remove(key);
        assert_rejects(&REQUEST, &value);
    }
}
