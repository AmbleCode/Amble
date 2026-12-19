//! `src/git-refs.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_FULL_REF_SCHEMA as FULL_REF, GIT_TOOLS_OPERATION_SCHEMA as OPERATION,
    GIT_TOOLS_QUERY_SCHEMA as QUERY, GIT_TOOLS_REFLOG_DETAILS_SCHEMA as REFLOG,
    GIT_TOOLS_REFS_DETAILS_SCHEMA as REFS, GIT_TOOLS_REF_DETAILS_SCHEMA as REF,
};
use serde_json::{json, Value};

use crate::support::*;

fn oid() -> String {
    "a".repeat(40)
}

fn other() -> String {
    "b".repeat(40)
}

fn token() -> String {
    "c".repeat(64)
}

fn row() -> Value {
    json!({
        "ref": "refs/heads/main", "kind": "local", "oid": oid(), "objectType": "commit",
        "commitOid": oid(), "symbolicTarget": null, "upstream": null,
        "comparison": { "ahead": 0, "behind": 0, "mergeBaseOid": oid() },
        "occupancy": { "current": true, "elsewhere": false },
        "protection": { "status": "unknown", "source": null, "revision": null },
    })
}

fn page() -> Value {
    json!({
        "workspaceId": "w", "base": { "ref": "HEAD", "oid": oid() },
        "coverage": "heads-remotes-tags", "totalCount": 1, "rows": [row()], "refsToken": token(),
    })
}

/// TS: full refs reject revision syntax and tracking carries reviewed objects/config token
#[test]
fn full_refs_reject_revision_syntax() {
    for name in [
        "refs/remotes/origin/main",
        "refs/heads/-flag",
        "refs/heads/caf\u{e9}",
        "refs/heads/feature+one",
        "refs/tags/\u{7248}\u{672c}",
        "refs/remotes/origin/na\u{ef}ve",
    ] {
        assert_eq!(parsed(&FULL_REF, &json!(name)), name);
    }
    for name in [
        "main",
        "HEAD@{0}",
        "refs/heads/../outside",
        "refs/heads/a.lock",
        "refs/heads/a b",
        "refs/heads/a@{0}",
        "refs/heads/a~1",
        "refs/heads/a^",
        "refs/heads/a:b",
        "refs/heads/a?b",
        "refs/heads/a*b",
        "refs/heads/a[b",
        "refs/heads/a\\b",
        "refs/heads/a\u{7f}b",
        "refs/heads/a\u{1}b",
        "refs/heads/.hidden",
        "refs/heads/a.lock/child",
        "refs/heads/a//b",
        "refs/heads/a.",
        "refs/heads/",
    ] {
        assert_rejects(&FULL_REF, &json!(name));
    }
    let set = json!({
        "kind": "branchTrackingSet", "branch": "refs/heads/main", "branchOid": oid(),
        "upstream": "refs/remotes/origin/main", "upstreamOid": other(), "refsToken": token(),
    });
    assert_unchanged(&OPERATION, &set);
    for delta in [
        json!({ "refsToken": UNDEFINED }),
        json!({ "upstreamOid": UNDEFINED }),
        json!({ "upstream": "refs/tags/v1" }),
        json!({ "branch": "refs/remotes/origin/main" }),
        json!({ "configKey": "arbitrary" }),
    ] {
        assert_rejects(&OPERATION, &with(&set, delta));
    }
    assert_rejects(
        &OPERATION,
        &json!({
            "kind": "branchTrackingClear", "branch": "refs/heads/main", "branchOid": oid(),
            "refsToken": token(),
        }),
    );
}

/// TS: annotated/noncommit refs preserve object identity without inventing commit facts
#[test]
fn noncommit_refs_preserve_object_identity() {
    let tag = with(
        &row(),
        json!({ "ref": "refs/tags/v1", "kind": "tag", "objectType": "tag", "oid": other() }),
    );
    assert_eq!(parsed(&REF, &tag)["commitOid"], oid());
    let tree = with(
        &tag,
        json!({ "objectType": "tree", "commitOid": null, "comparison": null }),
    );
    assert!(parsed(&REF, &tree)["commitOid"].is_null());
    let compared = json!({ "comparison": row()["comparison"] });
    assert_rejects(&REF, &with(&tree, compared));
    assert_rejects(&REF, &with(&row(), json!({ "commitOid": other() })));
    assert_rejects(&REF, &with(&tag, json!({ "kind": "local" })));
}

/// TS: missing upstream and unknown protection are explicit, while known facts need provenance
#[test]
fn missing_upstream_and_unknown_protection_are_explicit() {
    let missing = json!({
        "ref": "refs/remotes/origin/deleted", "status": "missing", "oid": null, "ahead": null,
        "behind": null,
    });
    let upstream = |value: Value| with(&row(), json!({ "upstream": value }));
    assert_eq!(
        parsed(&REF, &upstream(missing.clone()))["upstream"]["status"],
        "missing"
    );
    assert_rejects(&REF, &upstream(with(&missing, json!({ "ahead": 0 }))));
    let resolved = with(&missing, json!({ "status": "resolved" }));
    assert_rejects(&REF, &upstream(resolved));
    let protection = |value: Value| with(&row(), json!({ "protection": value }));
    assert_rejects(
        &REF,
        &protection(json!({ "status": "unprotected", "source": null, "revision": null })),
    );
    let protected = protection(
        json!({ "status": "protected", "source": "project-policy", "revision": token() }),
    );
    assert_eq!(
        parsed(&REF, &protected)["protection"]["status"],
        "protected"
    );
}

/// TS: unrelated bases, path-free multiple occupancy and bounded ref counts remain truthful
#[test]
fn unrelated_bases_and_bounded_counts_remain_truthful() {
    let unrelated = with(
        &row(),
        json!({
            "comparison": { "ahead": 2, "behind": 3, "mergeBaseOid": null },
            "occupancy": { "current": true, "elsewhere": true },
        }),
    );
    let value = parsed(&REFS, &with(&page(), json!({ "rows": [unrelated] })));
    assert!(value["rows"][0]["comparison"]["mergeBaseOid"].is_null());
    assert_rejects(
        &REFS,
        &with(&page(), json!({ "rows": [row(), row()], "totalCount": 2 })),
    );
    assert_rejects(&REFS, &with(&page(), json!({ "totalCount": 0 })));
    let exposed = with(
        &row(),
        json!({ "occupancy": { "current": false, "elsewhere": true, "path": "/unapproved" } }),
    );
    assert_rejects(&REFS, &with(&page(), json!({ "rows": [exposed] })));
    let unborn = with(
        &page(),
        json!({
            "base": { "ref": null, "oid": null },
            "rows": [with(&row(), json!({ "comparison": null }))],
        }),
    );
    assert!(parsed(&REFS, &unborn)["base"]["oid"].is_null());
}

/// TS: reflog selectors are display-only and actual bounded coverage includes source identity
#[test]
fn reflog_selectors_are_display_only() {
    let entry = json!({
        "entryId": "entry", "oid": oid(), "selector": "HEAD@{0}", "subject": null,
        "createdAt": null,
    });
    let log = json!({
        "workspaceId": "w", "ref": "HEAD", "resolvedOid": oid(), "entries": [entry],
        "coverage": "complete", "totalObserved": 1, "reflogToken": token(),
    });
    assert_eq!(parsed(&REFLOG, &log)["entries"][0]["selector"], "HEAD@{0}");
    let empty = with(
        &log,
        json!({ "resolvedOid": null, "entries": [], "totalObserved": 0 }),
    );
    assert_eq!(parsed(&REFLOG, &empty)["entries"], json!([]));
    let with_entry = |patch: Value| with(&log, json!({ "entries": [with(&entry, patch)] }));
    for selector in ["OTHER@{0}", "HEAD@{bad@{0}", "HEAD@{0};command"] {
        assert_rejects(&REFLOG, &with_entry(json!({ "selector": selector })));
    }
    assert_rejects(
        &QUERY,
        &json!({ "kind": "reflogDetails", "ref": "HEAD@{0}" }),
    );
    assert_accepts(&QUERY, &json!({ "kind": "reflogDetails", "ref": "HEAD" }));
    let subject = json!({ "subject": "https://example.invalid?token=synthetic" });
    assert_rejects(&REFLOG, &with_entry(subject));
}

/// TS: real outbound boundary accepts full-ref pages and rejects contradictory or injected facts
#[test]
fn outbound_boundary_accepts_full_ref_pages_only() {
    let name = "refs/heads/caf\u{e9}+one";
    let named = with(&row(), json!({ "ref": name }));
    let result = with(
        &page(),
        json!({ "base": { "ref": name, "oid": oid() }, "rows": [named] }),
    );
    let query = json!({ "kind": "refsDetails", "base": name });
    assert_eq!(parsed(&QUERY, &query)["base"], name);
    let wire = |value: Value| {
        session(json!({
            "type": "git.tools.read.response",
            "payload": { "requestId": "refs-read", "workspaceId": "w", "result": value },
        }))
    };
    assert_outbound(&wire(result.clone()), true);
    let rows = |patch: Value| json!({ "rows": [with(&row(), patch)] });
    for delta in [
        rows(json!({ "ref": "refs/heads/a@{0}" })),
        rows(json!({ "objectType": "blob", "commitOid": null })),
        rows(json!({ "kind": "tag" })),
        json!({ "privilegedPaths": ["/synthetic-unapproved"] }),
    ] {
        assert_outbound(&wire(with(&result, delta)), false);
    }
    assert_outbound(
        &with(&wire(result), json!({ "type": "other-envelope" })),
        false,
    );
    assert_outbound(
        &wire(json!({
            "workspaceId": "w", "ref": name, "resolvedOid": oid(),
            "entries": [{
                "entryId": "entry", "oid": oid(), "selector": format!("{name}@{{0}}"),
                "subject": null, "createdAt": null,
            }],
            "coverage": "complete", "totalObserved": 1, "reflogToken": token(),
        })),
        true,
    );
}
