//! `src/git-project-policy.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST, GIT_TOOLS_PROJECT_GIT_POLICY_SCHEMA as POLICY,
    GIT_TOOLS_QUERY_SCHEMA as QUERY, GIT_TOOLS_REMOTE_PROTECTION_RESULT_SCHEMA as REMOTE_RESULT,
    GIT_TOOLS_REMOTE_PROTECTION_SCHEMA as REMOTE,
};
use serde_json::{json, Value};

use crate::support::*;

fn head() -> String {
    "a".repeat(40)
}

fn entries() -> Value {
    json!([
        { "ref": "refs/heads/main", "status": "protected" },
        { "ref": "refs/heads/caf\u{e9}+one", "status": "unprotected" },
    ])
}

fn page() -> Value {
    json!({
        "workspaceId": "w", "projectId": "p", "revision": "revision-one",
        "entries": entries(), "source": "host-owner",
    })
}

fn snapshot() -> Value {
    json!({
        "workspaceId": "w", "head": head(), "branch": "main", "stateToken": "b".repeat(64),
        "stagedCount": 0, "files": [], "branches": [], "stashes": [], "tags": [], "remotes": [],
        "inProgress": null, "history": [], "reflog": [],
    })
}

fn wire(value: Value) -> Value {
    session(json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": value },
    }))
}

fn execute_wire(field: &str, value: Value) -> Value {
    let mut payload = json!({
        "requestId": "r", "workspaceId": "w", "snapshot": snapshot(), "outcome": "completed",
    });
    payload[field] = value;
    session(json!({ "type": "git.tools.execute.response", "payload": payload }))
}

fn operation() -> Value {
    json!({
        "kind": "projectGitPolicySet", "projectId": "p", "expectedRevision": null,
        "entries": entries(), "confirm": true,
    })
}

fn request(op: Value) -> Value {
    json!({
        "type": "git.tools.execute.request", "requestId": "r", "workspaceId": "w",
        "expectedHead": head(), "expectedState": "b".repeat(64), "operation": op,
    })
}

/// TS: project policy reads distinguish absent decisions from explicitly stored empty or selected policies
#[test]
fn policy_reads_distinguish_absent_from_stored_decisions() {
    assert_unchanged(&QUERY, &json!({ "kind": "projectGitPolicy" }));
    for value in [
        page(),
        with(&page(), json!({ "revision": null, "entries": [] })),
        with(&page(), json!({ "entries": [] })),
    ] {
        assert_unchanged(&POLICY, &value);
        assert_outbound(&wire(value), true);
    }
}

/// TS: policy schema and actual outbound validator refuse invented defaults, provenance and nonlocal decisions
#[test]
fn policy_refuses_invented_defaults_and_nonlocal_decisions() {
    let too_many: Vec<_> = (0..1001)
        .map(|i| json!({ "ref": format!("refs/heads/topic-{i}"), "status": "protected" }))
        .collect();
    let first = entries()[0].clone();
    let one = |name: &str, status: &str| json!({ "entries": [{ "ref": name, "status": status }] });
    for delta in [
        json!({ "revision": null }),
        json!({ "source": "repository-config" }),
        json!({ "projectId": "" }),
        json!({ "revision": "x".repeat(161) }),
        one("refs/tags/release", "protected"),
        one("refs/heads/main", "unknown"),
        json!({ "entries": [{ "ref": "refs/heads/main", "status": "unprotected", "pattern": "*" }] }),
        json!({ "entries": [first.clone(), first] }),
        json!({ "entries": too_many }),
        json!({ "defaultStatus": "unprotected" }),
        json!({ "path": "private" }),
    ] {
        let value = with(&page(), delta);
        assert_rejects(&POLICY, &value);
        assert_outbound(&wire(value), false);
    }
}

/// TS: policy replacement requires exact project revision decisions confirmation and outer guards
#[test]
fn policy_replacement_requires_exact_guards() {
    assert_eq!(
        parsed(&REQUEST, &request(operation()))["operation"],
        operation()
    );
    let cleared = json!({ "expectedRevision": "r", "entries": [] });
    assert_accepts(&REQUEST, &request(with(&operation(), cleared)));
    let first = entries()[0].clone();
    for delta in [
        json!({ "projectId": UNDEFINED }),
        json!({ "projectId": "" }),
        json!({ "expectedRevision": UNDEFINED }),
        json!({ "expectedRevision": "" }),
        json!({ "confirm": false }),
        json!({ "confirm": UNDEFINED }),
        json!({ "entries": [first.clone(), first] }),
        json!({ "entries": [{ "ref": "refs/remotes/origin/main", "status": "unprotected" }] }),
    ] {
        assert_rejects(&REQUEST, &request(with(&operation(), delta)));
    }
    for delta in [
        json!({ "expectedHead": UNDEFINED }),
        json!({ "expectedState": UNDEFINED }),
        json!({ "expectedState": "bad" }),
    ] {
        assert_rejects(&REQUEST, &with(&request(operation()), delta));
    }
    assert_rejects(
        &QUERY,
        &json!({ "kind": "projectGitPolicy", "projectId": "other" }),
    );
}

/// TS: completed policy projection must carry an actual stored revision through the full wire validator
#[test]
fn completed_policy_projection_carries_a_stored_revision() {
    let wire = |value| execute_wire("projectGitPolicy", value);
    assert_outbound(&wire(page()), true);
    assert_outbound(&wire(with(&page(), json!({ "entries": [] }))), true);
    assert_outbound(
        &wire(with(&page(), json!({ "revision": null, "entries": [] }))),
        false,
    );
}

fn remote() -> Value {
    json!({
        "workspaceId": "w", "projectId": "p", "remote": "origin", "ref": "refs/heads/caf\u{e9}+one",
        "destinationIdentity": "d".repeat(64), "remoteOid": head(), "status": "unknown",
        "revision": null, "source": "host-owner-remote", "reviewToken": "review",
        "expiresAt": "2026-10-10T01:00:00.000Z",
    })
}

/// TS: remote protection has independent strict scope and cannot project local or unspecified authority
#[test]
fn remote_protection_has_independent_strict_scope() {
    assert_unchanged(&REMOTE, &remote());
    assert_outbound(&wire(remote()), true);
    let preview = json!({
        "kind": "remoteProtectionPreview", "remote": "origin", "ref": remote()["ref"],
    });
    assert_eq!(parsed(&QUERY, &preview)["kind"], "remoteProtectionPreview");
    for delta in [
        json!({ "source": "host-owner" }),
        json!({ "remote": "" }),
        json!({ "ref": "refs/remotes/origin/main" }),
        json!({ "destinationIdentity": "bad" }),
        json!({ "destinationIdentity": "a".repeat(65) }),
        json!({ "remoteOid": null }),
        json!({ "status": "unprotected" }),
        json!({ "status": "unknown", "revision": "r" }),
        json!({ "url": "https://private.example/repo" }),
    ] {
        let value = with(&remote(), delta);
        assert_rejects(&REMOTE, &value);
        assert_outbound(&wire(value), false);
    }
    assert_rejects(&POLICY, &remote());
}

/// TS: remote protection operation and completed projection bind destination ref OID revision and explicit review
#[test]
fn remote_protection_operation_binds_destination_and_review() {
    let op = json!({
        "kind": "remoteProtectionSet", "projectId": "p", "remote": "origin", "ref": remote()["ref"],
        "destinationIdentity": remote()["destinationIdentity"], "remoteOid": head(),
        "expectedRevision": null, "status": "protected", "reviewToken": "review", "confirm": true,
    });
    assert_eq!(parsed(&REQUEST, &request(op.clone()))["operation"], op);
    for delta in [
        json!({ "destinationIdentity": UNDEFINED }),
        json!({ "projectId": UNDEFINED }),
        json!({ "remoteOid": null }),
        json!({ "reviewToken": UNDEFINED }),
        json!({ "expectedRevision": UNDEFINED }),
        json!({ "status": "unknown" }),
        json!({ "confirm": false }),
    ] {
        assert_rejects(&REQUEST, &request(with(&op, delta)));
    }
    let result = json!({
        "workspaceId": "w", "projectId": "p", "remote": op["remote"], "ref": op["ref"],
        "destinationIdentity": op["destinationIdentity"], "remoteOid": head(),
        "status": "protected", "revision": "new", "source": "host-owner-remote",
    });
    assert_unchanged(&REMOTE_RESULT, &result);
    assert_outbound(&execute_wire("remoteProtection", result.clone()), true);
    let unrevisioned = with(&result, json!({ "revision": null }));
    assert_outbound(&execute_wire("remoteProtection", unrevisioned), false);
}
