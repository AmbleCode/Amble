//! `src/git-remote-cleanup.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST, GIT_TOOLS_QUERY_SCHEMA as QUERY,
    GIT_TOOLS_REMOTE_BRANCH_CLEANUP_RESULT_SCHEMA as RESULT,
    GIT_TOOLS_REMOTE_BRANCH_CLEANUP_SCHEMA as PAGE,
};
use serde_json::{json, Value};

use crate::support::*;

const REF: &str = "refs/heads/caf\u{e9}+one";

fn oid() -> String {
    "a".repeat(40)
}

fn destination() -> String {
    "b".repeat(64)
}

fn page() -> Value {
    json!({
        "workspaceId": "w", "projectId": "p", "remote": "origin", "ref": REF,
        "baseRef": "refs/heads/main", "baseOid": "d".repeat(40),
        "destinationIdentity": destination(), "remoteOid": oid(), "source": "host-owner-remote",
        "purpose": "remote-branch-cleanup", "status": "unprotected", "revision": "policy-one",
        "reviewToken": "cleanup-review", "expiresAt": "2099-01-01T00:00:00Z",
        "eligibility": "ready",
    })
}

fn operation() -> Value {
    json!({
        "kind": "remoteBranchCleanupDelete", "projectId": "p", "remote": "origin", "ref": REF,
        "baseRef": "refs/heads/main", "baseOid": "d".repeat(40),
        "destinationIdentity": destination(), "remoteOid": oid(), "policyRevision": "policy-one",
        "reviewToken": "cleanup-review", "confirm": true,
    })
}

fn result() -> Value {
    json!({
        "workspaceId": "w", "projectId": "p", "remote": "origin", "ref": REF,
        "baseRef": "refs/heads/main", "baseOid": "d".repeat(40),
        "destinationIdentity": destination(), "remoteOid": null, "selectedRemoteOid": oid(),
        "source": "host-owner-remote", "purpose": "remote-branch-cleanup",
        "status": "unprotected", "revision": "policy-one", "effect": "deleted-merged-branch",
    })
}

fn snapshot() -> Value {
    json!({
        "workspaceId": "w", "head": oid(), "branch": "main", "stateToken": "c".repeat(64),
        "stagedCount": 0, "files": [], "branches": [], "stashes": [], "tags": [], "remotes": [],
        "inProgress": null, "history": [], "reflog": [],
    })
}

/// TS: reviewed cleanup requires a full branch ref, exact destination and non-null policy revision
#[test]
fn reviewed_cleanup_requires_a_full_branch_ref_and_revision() {
    let preview = |name: &str| {
        json!({
            "kind": "remoteBranchCleanupPreview", "remote": "origin", "ref": name,
            "baseRef": "refs/heads/main",
        })
    };
    assert_accepts(&QUERY, &preview(REF));
    for name in [
        "refs/heads/",
        "refs/tags/topic",
        "refs/remotes/origin/topic",
        "topic",
        "refs/heads/../topic",
    ] {
        assert_rejects(&QUERY, &preview(name));
    }
    let request = |value: Value| {
        json!({
            "type": "git.tools.execute.request", "requestId": "r", "workspaceId": "w",
            "operation": value, "expectedHead": oid(), "expectedState": "c".repeat(64),
        })
    };
    assert_accepts(&REQUEST, &request(operation()));
    for patch in [
        json!({ "policyRevision": null }),
        json!({ "confirm": false }),
        json!({ "destinationIdentity": "x" }),
        json!({ "remoteOid": "a".repeat(41) }),
        json!({ "url": "https://example.invalid" }),
        json!({ "force": true }),
    ] {
        assert_rejects(&REQUEST, &request(with(&operation(), patch)));
    }
}

/// TS: cleanup inspection distinguishes absent/unknown/protected without borrowing policy-edit purpose
#[test]
fn inspection_distinguishes_absent_unknown_and_protected() {
    assert_accepts(&PAGE, &page());
    let absent = json!({
        "remoteOid": null, "eligibility": "branch-absent", "status": "unknown", "revision": null,
    });
    assert_accepts(&PAGE, &with(&page(), absent));
    let protected = json!({ "status": "protected", "eligibility": "protected" });
    assert_accepts(&PAGE, &with(&page(), protected));
    for patch in [
        json!({ "purpose": "remote-protection" }),
        json!({ "baseRef": REF }),
        json!({ "baseOid": null }),
        json!({ "purpose": UNDEFINED }),
        json!({ "status": "unknown" }),
        json!({ "revision": null }),
        json!({ "source": "repo-config" }),
        json!({ "destinationIdentity": "raw-url" }),
    ] {
        assert_rejects(&PAGE, &with(&page(), patch));
    }
}

/// TS: cleanup completion is exact unprotected policy provenance and a removed selected OID
#[test]
fn completion_is_exact_policy_provenance() {
    assert_accepts(&RESULT, &result());
    for patch in [
        json!({ "remoteOid": oid() }),
        json!({ "selectedRemoteOid": null }),
        json!({ "status": "protected" }),
        json!({ "revision": null }),
        json!({ "effect": "published" }),
        json!({ "purpose": "remote-protection" }),
        json!({ "baseRef": REF }),
        json!({ "baseOid": null }),
        json!({ "url": "secret" }),
    ] {
        assert_rejects(&RESULT, &with(&result(), patch));
    }
}

/// TS: owned outbound wire validator accepts exact cleanup pages/results and rejects forged completion
#[test]
fn outbound_validator_rejects_forged_completion() {
    let read = session(json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": page() },
    }));
    assert_outbound(&read, true);
    let execute = |value: Value| {
        session(json!({
            "type": "git.tools.execute.response",
            "payload": {
                "requestId": "r", "workspaceId": "w", "snapshot": snapshot(),
                "outcome": "completed", "remoteBranchCleanup": value,
            },
        }))
    };
    assert_outbound(&execute(result()), true);
    assert_outbound(
        &execute(with(&result(), json!({ "status": "protected" }))),
        false,
    );
}
