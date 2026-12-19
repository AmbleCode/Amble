//! `src/git-submodules.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST, GIT_TOOLS_OPERATION_SCHEMA as OPERATION,
    GIT_TOOLS_QUERY_SCHEMA as QUERY, GIT_TOOLS_SUBMODULES_DETAILS_SCHEMA as DETAILS,
};
use serde_json::{json, Value};

use crate::support::*;

const TOKEN: &str = "opaque-selection";

fn oid() -> String {
    "a".repeat(40)
}

fn staged_oid() -> String {
    "b".repeat(64)
}

fn row() -> Value {
    json!({
        "moduleId": "selected-module", "path": "vendor/dep", "name": "caf\u{e9}+dep",
        "recordedOid": oid(), "index": [{ "stage": 0, "mode": "160000", "oid": staged_oid() }],
        "indexConflicted": false, "checkout": "present", "currentOid": oid(), "dirty": false,
        "configuredBranch": ".", "updateMode": "checkout",
    })
}

fn page() -> Value {
    json!({
        "workspaceId": "w", "modulesToken": TOKEN, "rows": [row()], "totalCount": 1,
        "coverage": "parent-recorded",
    })
}

fn page_of(row: &Value) -> Value {
    with(&page(), json!({ "rows": [row] }))
}

fn wire(result: Value) -> Value {
    session(json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": result },
    }))
}

/// TS: submodule observations preserve distinct recorded, staged and current commits and unmerged modes
#[test]
fn observations_preserve_commits_and_unmerged_modes() {
    assert_unchanged(&DETAILS, &page());
    let entry =
        |stage: u8, mode: &str, oid: String| json!({ "stage": stage, "mode": mode, "oid": oid });
    let mixed = with(
        &row(),
        json!({
            "indexConflicted": true,
            "index": [
                entry(1, "100644", oid()),
                entry(2, "160000", staged_oid()),
                entry(3, "120000", oid()),
            ],
        }),
    );
    assert_eq!(parsed(&DETAILS, &page_of(&mixed))["rows"][0], mixed);
    for index in [
        json!([entry(0, "160000", oid()), entry(2, "160000", oid())]),
        json!([entry(1, "160000", oid()), entry(1, "100644", oid())]),
        json!([entry(4, "160000", oid())]),
        json!([entry(0, "040000", oid())]),
        json!([entry(0, "160000", "a".repeat(41))]),
    ] {
        assert_rejects(&DETAILS, &page_of(&with(&row(), json!({ "index": index }))));
    }
    assert_rejects(
        &DETAILS,
        &page_of(&with(&mixed, json!({ "indexConflicted": false }))),
    );
}

/// TS: absent, unsupported and unborn children never fabricate clean current facts
#[test]
fn unobservable_children_never_fabricate_facts() {
    for checkout in ["absent", "unavailable"] {
        let missing = with(
            &row(),
            json!({
                "checkout": checkout, "currentOid": null, "dirty": null, "name": null,
                "configuredBranch": null, "updateMode": null,
            }),
        );
        assert_eq!(parsed(&DETAILS, &page_of(&missing))["rows"][0], missing);
        for patch in [json!({ "dirty": false }), json!({ "currentOid": oid() })] {
            assert_rejects(&DETAILS, &page_of(&with(&missing, patch)));
        }
    }
    let unborn = with(&row(), json!({ "currentOid": null, "dirty": true }));
    assert!(parsed(&DETAILS, &page_of(&unborn))["rows"][0]["currentOid"].is_null());
    assert_rejects(&DETAILS, &page_of(&with(&row(), json!({ "dirty": null }))));
}

/// TS: missing definitions cannot retain branch or update configuration in canonical outbound pages
#[test]
fn missing_definitions_cannot_retain_configuration() {
    let absent = with(
        &row(),
        json!({ "name": null, "configuredBranch": null, "updateMode": null }),
    );
    let unconfigured = with(
        &row(),
        json!({ "configuredBranch": null, "updateMode": null }),
    );
    for valid in [&absent, &unconfigured] {
        let value = page_of(valid);
        assert_unchanged(&DETAILS, &value);
        assert_outbound(&wire(value), true);
    }
    for patch in [
        json!({ "configuredBranch": "." }),
        json!({ "updateMode": "checkout" }),
    ] {
        let value = page_of(&with(&absent, patch));
        assert_rejects(&DETAILS, &value);
        assert_outbound(&wire(value), false);
    }
}

/// TS: submodule pages refuse private fields, unsafe display text and ambiguous or excessive selections
#[test]
fn pages_refuse_private_fields_and_ambiguous_selections() {
    for patch in [
        json!({ "path": "../outside" }),
        json!({ "url": "https://private.example/repo" }),
        json!({ "gitDir": "/private" }),
        json!({ "name": "https://user:secret@example/repo" }),
        json!({ "configuredBranch": "https://example/repo?secret=value" }),
        json!({ "name": "line\ncontrol" }),
        json!({ "configuredBranch": "del\u{7f}control" }),
        json!({ "updateMode": "!command" }),
    ] {
        assert_rejects(&DETAILS, &page_of(&with(&row(), patch)));
    }
    let different = with(&row(), json!({ "moduleId": "different" }));
    for patch in [
        json!({ "rows": [row(), row()], "totalCount": 2 }),
        json!({ "rows": [row(), different], "totalCount": 2 }),
        json!({ "totalCount": 0 }),
        json!({ "totalCount": 1001 }),
        json!({ "modulesToken": "x".repeat(161) }),
        json!({ "coverage": "recursive" }),
    ] {
        assert_rejects(&DETAILS, &with(&page(), patch));
    }
}

/// TS: submodule reads bound cursor and page size without accepting child paths
#[test]
fn reads_bound_cursor_and_page_size() {
    let query = json!({ "kind": "submodulesDetails", "limit": 100, "cursor": "x".repeat(2048) });
    assert_eq!(parsed(&QUERY, &query)["limit"], 100);
    for extra in [
        json!({ "limit": 0 }),
        json!({ "limit": 101 }),
        json!({ "cursor": "" }),
        json!({ "cursor": "x".repeat(2049) }),
        json!({ "path": "child" }),
    ] {
        assert_rejects(
            &QUERY,
            &with(&json!({ "kind": "submodulesDetails" }), extra),
        );
    }
}

/// TS: local checkout requires selected exact object, confirmation and existing outer guards
#[test]
fn local_checkout_requires_exact_object_and_confirmation() {
    let operation = json!({
        "kind": "submoduleCheckout", "moduleId": "selected-module", "modulesToken": TOKEN,
        "target": "recorded", "targetOid": oid(), "confirm": true,
    });
    let request = json!({
        "type": "git.tools.execute.request", "requestId": "r", "workspaceId": "w",
        "operation": operation, "expectedHead": oid(), "expectedState": "c".repeat(64),
    });
    assert_unchanged(&REQUEST, &request);
    let indexed = with(
        &operation,
        json!({ "target": "index", "targetOid": staged_oid() }),
    );
    assert_eq!(parsed(&OPERATION, &indexed)["targetOid"], staged_oid());
    for extra in [
        json!({ "moduleId": "" }),
        json!({ "modulesToken": "" }),
        json!({ "modulesToken": "x".repeat(161) }),
        json!({ "target": "remote" }),
        json!({ "targetOid": "HEAD" }),
        json!({ "confirm": false }),
        json!({ "confirm": UNDEFINED }),
        json!({ "path": "child" }),
        json!({ "fetch": true }),
        json!({ "recursive": true }),
    ] {
        assert_rejects(&OPERATION, &with(&operation, extra));
    }
    for key in ["expectedState", "expectedHead"] {
        let mut value = request.clone();
        value.as_object_mut().unwrap().shift_remove(key);
        assert_rejects(&REQUEST, &value);
    }
}

/// TS: actual canonical outbound boundary validates submodule pages and refuses contradictory/private data
#[test]
fn outbound_boundary_validates_submodule_pages() {
    assert_outbound(&wire(page()), true);
    for patch in [
        json!({ "url": "private" }),
        json!({ "rows": [with(&row(), json!({ "checkout": "absent" }))] }),
        json!({ "rows": [with(&row(), json!({ "indexConflicted": true }))] }),
    ] {
        assert_outbound(&wire(with(&page(), patch)), false);
    }
    assert_outbound(&with(&wire(page()), json!({ "type": "other" })), false);
}
