//! `src/git-remote-tags.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_OPERATION_SCHEMA as OPERATION, GIT_TOOLS_QUERY_SCHEMA as QUERY,
    GIT_TOOLS_REMOTE_PROTECTION_DECISION_SCHEMA as BRANCH_DECISION,
    GIT_TOOLS_REMOTE_PROTECTION_KEY_SCHEMA as BRANCH_KEY,
    GIT_TOOLS_REMOTE_PUBLICATION_RESULT_SCHEMA as PUBLICATION_RESULT,
    GIT_TOOLS_REMOTE_PUBLICATION_SCHEMA as PUBLICATION,
    GIT_TOOLS_REMOTE_TAG_DELETION_RESULT_SCHEMA as DELETION_RESULT,
    GIT_TOOLS_REMOTE_TAG_DELETION_SCHEMA as DELETION,
    GIT_TOOLS_REMOTE_TAG_PROTECTION_RESULT_SCHEMA as PROTECTION_RESULT,
    GIT_TOOLS_REMOTE_TAG_PROTECTION_SCHEMA as PROTECTION,
};
use serde_json::{json, Value};

use crate::support::*;

const TAG: &str = "refs/tags/release+\u{e9}";
const EXPIRES: &str = "2099-01-01T00:00:00Z";

fn destination() -> String {
    "a".repeat(64)
}

fn remote_oid() -> String {
    "b".repeat(40)
}

fn key() -> Value {
    json!({ "remote": "origin", "destinationIdentity": destination(), "ref": TAG })
}

fn fields() -> Value {
    with(
        &key(),
        json!({
            "workspaceId": "w", "projectId": "p", "remoteOid": remote_oid(),
            "source": "host-owner-remote",
        }),
    )
}

fn preview() -> Value {
    with(
        &fields(),
        json!({
            "status": "unprotected", "revision": "policy-one", "reviewToken": "tag-review",
            "expiresAt": EXPIRES,
        }),
    )
}

/// TS: tag policy and deletion use strict separate purposes and cannot enter the retained branch namespace
#[test]
fn tag_policy_and_deletion_use_strict_separate_purposes() {
    assert_rejects(&BRANCH_KEY, &key());
    assert_rejects(
        &BRANCH_DECISION,
        &with(
            &key(),
            json!({ "status": "unprotected", "revision": "policy-one" }),
        ),
    );
    macro_rules! page {
        ($schema:expr, $purpose:literal) => {
            let page = with(&preview(), json!({ "purpose": $purpose }));
            assert_accepts($schema, &page);
            for changed in [
                json!({ "purpose": "remote-branch-deletion" }),
                json!({ "ref": "refs/heads/main" }),
                json!({ "rawUrl": "credential" }),
                json!({ "status": "unknown", "revision": "policy-one" }),
                json!({ "status": "protected", "revision": null }),
            ] {
                assert_rejects($schema, &with(&page, changed));
            }
            assert_accepts(
                $schema,
                &with(&page, json!({ "status": "unknown", "revision": null })),
            );
        };
    }
    page!(&PROTECTION, "remote-tag-protection");
    page!(&DELETION, "remote-tag-deletion");
}

/// TS: strict tag operations accept only full tags and exact purpose fields and reject shell-shaped or branch inputs
#[test]
fn strict_tag_operations_accept_only_full_tags() {
    let policy = with(
        &key(),
        json!({
            "kind": "remoteTagProtectionSet", "projectId": "p", "remoteOid": remote_oid(),
            "expectedRevision": null, "status": "protected", "reviewToken": "tag-review",
            "confirm": true,
        }),
    );
    let deletion = with(
        &key(),
        json!({
            "kind": "remoteTagDeleteReviewed", "projectId": "p", "remoteOid": remote_oid(),
            "policyRevision": "policy-one", "reviewToken": "tag-review", "confirm": true,
        }),
    );
    for operation in [policy, deletion] {
        assert_accepts(&OPERATION, &operation);
        for changed in [
            json!({ "ref": "refs/heads/main" }),
            json!({ "ref": "--all" }),
            json!({ "ref": "refs/tags/release; rm" }),
            json!({ "confirm": false }),
            json!({ "rawArgs": ["push", "--mirror"] }),
            json!({ "remoteOid": null }),
            json!({ "destinationIdentity": "url" }),
        ] {
            assert_rejects(&OPERATION, &with(&operation, changed));
        }
    }
    for kind in ["remoteTagProtectionPreview", "remoteTagDeletionPreview"] {
        assert_accepts(
            &QUERY,
            &json!({ "kind": kind, "remote": "origin", "ref": TAG }),
        );
    }
}

/// TS: tag result schemas cannot relabel branch completion or grant protected deletion
#[test]
fn tag_results_cannot_relabel_branch_completion() {
    let policy = with(
        &fields(),
        json!({
            "purpose": "remote-tag-protection", "status": "protected", "revision": "policy-two",
        }),
    );
    let deletion = with(
        &fields(),
        json!({
            "purpose": "remote-tag-deletion", "remoteOid": null, "selectedRemoteOid": remote_oid(),
            "effect": "deleted", "status": "unprotected", "revision": "policy-one",
        }),
    );
    assert_accepts(&PROTECTION_RESULT, &policy);
    assert_accepts(&DELETION_RESULT, &deletion);
    for changed in [
        json!({ "ref": "refs/heads/main" }),
        json!({ "purpose": "remote-branch-deletion" }),
        json!({ "status": "protected" }),
        json!({ "revision": null }),
        json!({ "remoteOid": remote_oid() }),
        json!({ "selectedRemoteOid": null }),
    ] {
        assert_rejects(&DELETION_RESULT, &with(&deletion, changed));
    }
}

/// TS: internal tag deletion observations and results retain the exact unpeeled tag ref and object
#[test]
fn internal_tag_deletion_retains_the_unpeeled_ref() {
    let page = json!({
        "workspaceId": "w", "remote": "origin", "ref": TAG, "action": "remoteTagDelete",
        "localOid": null, "remoteOid": remote_oid(), "reviewToken": "private-review",
        "expiresAt": EXPIRES, "eligibility": "ready",
    });
    assert_accepts(&PUBLICATION, &page);
    assert_accepts(
        &PUBLICATION,
        &with(
            &page,
            json!({ "remoteOid": null, "eligibility": "remote-tag-absent" }),
        ),
    );
    assert_rejects(
        &PUBLICATION,
        &with(&page, json!({ "ref": "refs/heads/main" })),
    );
    assert_rejects(
        &PUBLICATION,
        &with(&page, json!({ "ref": format!("{TAG}^{{}} ") })),
    );
    let result = json!({
        "workspaceId": "w", "remote": "origin", "ref": TAG, "action": "remoteTagDelete",
        "localOid": null, "remoteOid": null, "selectedRemoteOid": remote_oid(),
        "effect": "deleted",
    });
    assert_accepts(&PUBLICATION_RESULT, &result);
    assert_rejects(
        &PUBLICATION_RESULT,
        &with(&result, json!({ "action": "tagPublish" })),
    );
}
