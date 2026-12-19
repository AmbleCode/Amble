//! `src/git-lfs.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_LFS_DETAILS_SCHEMA as DETAILS, GIT_TOOLS_LFS_POINTER_SCHEMA as POINTER,
    GIT_TOOLS_QUERY_SCHEMA as QUERY,
};
use serde_json::{json, Value};

use crate::support::*;

const EMPTY_HASH: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

fn hash() -> String {
    "a".repeat(64)
}

fn object() -> String {
    "b".repeat(40)
}

fn lfs() -> Value {
    json!({ "attribute": "lfs", "reported": "lfs" })
}

fn other() -> Value {
    json!({ "attribute": "other", "reported": "unspecified" })
}

fn pointer() -> Value {
    json!({ "kind": "pointer", "oid": hash(), "size": "4", "canonical": true, "extensions": [] })
}

fn row() -> Value {
    json!({
        "path": "assets/caf\u{e9}.bin",
        "attributes": { "working": other(), "index": lfs() },
        "index": {
            "kind": "blob", "oid": object(), "mode": "100644", "byteLength": "126",
            "pointer": pointer(),
        },
        "working": {
            "kind": "file", "byteLength": "4", "completeSha256": hash(),
            "pointer": { "kind": "not-pointer" }, "hashStatus": "complete",
        },
        "content": "hydrated",
    })
}

fn page_of(rows: &[Value]) -> Value {
    json!({
        "workspaceId": "w",
        "rows": rows,
        "attributeScope": "repository-local",
        "network": "not-contacted",
        "tool": { "status": "unprobed", "version": null },
    })
}

fn page() -> Value {
    page_of(&[row()])
}

fn wire(result: Value) -> Value {
    session(json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": result },
    }))
}

/// `parse(page([value])).rows[0].content`.
#[track_caller]
fn content_of(value: &Value) -> Value {
    parsed(&DETAILS, &page_of(std::slice::from_ref(value)))["rows"][0]["content"].clone()
}

/// TS: LFS facts retain index provenance, exact hashes and unprobed tool status through the actual outbound boundary
#[test]
fn lfs_facts_retain_provenance_through_the_outbound_boundary() {
    assert_unchanged(&DETAILS, &page());
    assert_outbound(&wire(page()), true);
    let inexact = with(&pointer(), json!({ "canonical": false }));
    let index = with(&row()["index"], json!({ "pointer": inexact }));
    assert_eq!(
        content_of(&with(&row(), json!({ "index": index }))),
        "hydrated"
    );
    for change in [
        json!({ "tool": { "status": "available", "version": "3.6" } }),
        json!({ "tool": { "status": "unprobed", "version": "3.6" } }),
        json!({ "network": "available" }),
        json!({ "attributeScope": "global" }),
        json!({ "endpoint": "private" }),
    ] {
        assert_outbound(&wire(with(&page(), change)), false);
    }
}

/// TS: hydration refuses missing index provenance, partial hashes, mismatched bytes and unsupported extensions
#[test]
fn hydration_refuses_unproven_facts() {
    let valid = row();
    let index = |patch| json!({ "index": with(&valid["index"], patch) });
    let working = |patch| json!({ "working": with(&valid["working"], patch) });
    let extended = json!({ "extensions": [{ "key": "ext-0-test", "oid": hash() }] });
    let changes = [
        json!({ "attributes": { "working": lfs(), "index": other() } }),
        json!({ "index": { "kind": "absent" } }),
        json!({ "index": { "kind": "conflicted" } }),
        json!({ "index": { "kind": "non-regular", "oid": object(), "mode": "160000" } }),
        index(json!({ "pointer": { "kind": "not-pointer" } })),
        index(json!({ "pointer": with(&pointer(), extended) })),
        working(json!({ "byteLength": "5" })),
        working(json!({ "completeSha256": "c".repeat(64) })),
        working(json!({ "hashStatus": "bounded", "completeSha256": null })),
        json!({ "working": { "kind": "non-regular" } }),
    ];
    for change in changes {
        let value = page_of(&[with(&valid, change)]);
        assert_rejects(&DETAILS, &value);
        assert_outbound(&wire(value), false);
    }
}

/// TS: empty hydration requires actual empty index and complete empty working hash
#[test]
fn empty_hydration_requires_an_empty_index_and_hash() {
    let index = json!({ "byteLength": "0", "pointer": { "kind": "empty" } });
    let working = json!({
        "byteLength": "0", "pointer": { "kind": "empty" }, "completeSha256": EMPTY_HASH,
    });
    let empty = with(
        &row(),
        json!({
            "index": with(&row()["index"], index),
            "working": with(&row()["working"], working),
        }),
    );
    assert_eq!(content_of(&empty), "hydrated");
    for patch in [
        json!({ "completeSha256": hash() }),
        json!({ "hashStatus": "bounded", "completeSha256": null }),
        json!({ "byteLength": "1" }),
    ] {
        let working = with(&empty["working"], patch);
        let changed = with(&empty, json!({ "working": working }));
        assert_rejects(&DETAILS, &page_of(&[changed]));
    }
}

/// TS: pointer, pointer-like, missing and modified states require their reported facts
#[test]
fn reported_states_require_their_facts() {
    let patched = |patch: Value| with(&row()["working"], patch);
    let stored = with(
        &row(),
        json!({
            "working": patched(json!({ "byteLength": "126", "pointer": pointer() })),
            "content": "pointer",
        }),
    );
    let missing = with(
        &row(),
        json!({ "working": { "kind": "absent" }, "content": "missing" }),
    );
    let modified = with(
        &row(),
        json!({
            "working": patched(json!({ "completeSha256": "d".repeat(64) })),
            "content": "modified",
        }),
    );
    let like = with(
        &stored,
        json!({ "attributes": { "working": lfs(), "index": other() }, "content": "pointer-like" }),
    );
    for value in [&stored, &missing, &modified, &like] {
        assert_eq!(content_of(value), value["content"]);
    }
    let elsewhere = with(&pointer(), json!({ "oid": "d".repeat(64) }));
    let mismatched = with(&stored["working"], json!({ "pointer": elsewhere }));
    for value in [
        with(&stored, json!({ "working": mismatched })),
        with(&missing, json!({ "working": row()["working"] })),
        with(&row(), json!({ "content": "modified" })),
        with(&like, json!({ "content": "ordinary" })),
        with(&row(), json!({ "content": "pointer-like" })),
    ] {
        assert_rejects(&DETAILS, &page_of(&[value]));
    }
}

/// TS: complete zero-byte hashes remain empty SHA256 even when the index stores an ordinary size-zero pointer
#[test]
fn zero_byte_hashes_remain_the_empty_sha256() {
    let stored = with(
        &pointer(),
        json!({ "size": "0", "oid": EMPTY_HASH, "canonical": false }),
    );
    let working = json!({
        "byteLength": "0", "completeSha256": EMPTY_HASH, "pointer": { "kind": "empty" },
    });
    let zero = with(
        &row(),
        json!({
            "index": with(&row()["index"], json!({ "pointer": stored })),
            "working": with(&row()["working"], working),
        }),
    );
    assert_eq!(content_of(&zero), "hydrated");
    assert_outbound(&wire(page_of(std::slice::from_ref(&zero))), true);
    let wrong_pointer = with(&zero["index"]["pointer"], json!({ "oid": hash() }));
    let impossible = with(
        &zero,
        json!({
            "index": with(&zero["index"], json!({ "pointer": wrong_pointer })),
            "working": with(&zero["working"], json!({ "completeSha256": hash() })),
        }),
    );
    let unparsed = with(
        &zero["working"],
        json!({ "pointer": { "kind": "not-pointer" } }),
    );
    for changed in [impossible, with(&zero, json!({ "working": unparsed }))] {
        assert_rejects(&DETAILS, &page_of(std::slice::from_ref(&changed)));
        assert_outbound(&wire(page_of(&[changed])), false);
    }
}

/// TS: pointer decimal sizes, extension priorities and exact object identities stay bounded without rounding
#[test]
fn pointer_sizes_priorities_and_identities_stay_bounded() {
    let largest = with(
        &pointer(),
        json!({ "size": "9223372036854775807", "canonical": false }),
    );
    assert_eq!(parsed(&POINTER, &largest)["size"], "9223372036854775807");
    let extension = |key: &str| json!({ "key": key, "oid": hash() });
    for change in [
        json!({ "size": "9223372036854775808" }),
        json!({ "size": "01" }),
        json!({ "size": "-1" }),
        json!({ "size": 4 }),
        json!({ "size": "1e2" }),
        json!({ "oid": hash().to_uppercase() }),
        json!({ "oid": object() }),
        json!({ "extensions": [extension("ext-0-one"), extension("ext-0-two")] }),
        json!({ "extensions": [extension("ext-10-two")] }),
    ] {
        assert_rejects(&POINTER, &with(&pointer(), change));
    }
    for patch in [
        json!({ "oid": "b".repeat(41) }),
        json!({ "mode": "120000" }),
        json!({ "byteLength": "1024" }),
        json!({ "byteLength": "0" }),
    ] {
        let index = with(&row()["index"], patch);
        assert_rejects(
            &DETAILS,
            &page_of(&[with(&row(), json!({ "index": index }))]),
        );
    }
}

/// TS: complete hashes enforce file and request limits while bounded observations remain unverified
#[test]
fn complete_hashes_enforce_file_and_request_limits() {
    let limit = 32 * 1024 * 1024;
    let working = with(
        &row()["working"],
        json!({ "byteLength": limit.to_string() }),
    );
    let large = with(
        &row(),
        json!({ "content": "unverified", "working": working }),
    );
    let second = with(&large, json!({ "path": "second" }));
    let both = page_of(&[large.clone(), second.clone()]);
    assert_eq!(parsed(&DETAILS, &both)["rows"].as_array().unwrap().len(), 2);
    let third = with(&row(), json!({ "path": "third" }));
    assert_rejects(&DETAILS, &page_of(&[large.clone(), second, third]));
    let over = with(
        &large["working"],
        json!({ "byteLength": (limit + 1).to_string() }),
    );
    assert_rejects(
        &DETAILS,
        &page_of(&[with(&large, json!({ "working": over }))]),
    );
    let unhashed = with(
        &large["working"],
        json!({
            "hashStatus": "bounded",
            "completeSha256": null,
            "pointer": { "kind": "unverified-pointer", "reason": "oversized" },
        }),
    );
    let bounded = with(&large, json!({ "working": unhashed }));
    assert_eq!(content_of(&bounded), "unverified");
    let hashed = with(&bounded["working"], json!({ "completeSha256": hash() }));
    assert_rejects(
        &DETAILS,
        &page_of(&[with(&bounded, json!({ "working": hashed }))]),
    );
}

/// TS: discriminated unavailable facts, reported attribute tokens and private data cannot invent observations
#[test]
fn unavailable_facts_cannot_invent_observations() {
    for kind in ["absent", "conflicted"] {
        let value = with(
            &row(),
            json!({ "index": { "kind": kind }, "content": "unverified" }),
        );
        let rows = parsed(&DETAILS, &page_of(&[value]))["rows"].clone();
        assert_eq!(rows.as_array().unwrap().len(), 1);
    }
    let disagrees = json!({ "attribute": "other", "reported": "lfs" });
    let set = json!({ "attribute": "lfs", "reported": "set" });
    for patch in [
        json!({ "attributes": { "working": disagrees, "index": lfs() } }),
        json!({ "attributes": { "working": other(), "index": set } }),
        json!({ "working": { "kind": "absent", "completeSha256": hash() }, "content": "missing" }),
        json!({ "content": "unverified", "index": { "kind": "conflicted", "oid": object() } }),
        json!({ "raw": "private content" }),
        json!({ "path": "../outside" }),
    ] {
        assert_rejects(&DETAILS, &page_of(&[with(&row(), patch)]));
    }
}

/// TS: LFS requests and pages retain exact unique bounded paths without caller refs or process options
#[test]
fn lfs_requests_retain_exact_unique_bounded_paths() {
    let query = json!({ "kind": "lfsDetails", "paths": ["caf\u{e9}", "Cafe\u{301}"] });
    assert_unchanged(&QUERY, &query);
    let many: Vec<_> = (0..101).map(|i| i.to_string()).collect();
    for paths in [json!([]), json!(["a", "a"]), json!(["../a"]), json!(many)] {
        assert_rejects(&QUERY, &json!({ "kind": "lfsDetails", "paths": paths }));
    }
    assert_rejects(
        &QUERY,
        &json!({ "kind": "lfsDetails", "paths": ["a"], "ref": "HEAD" }),
    );
    assert_rejects(&DETAILS, &page_of(&[row(), row()]));
    assert_rejects(&DETAILS, &page_of(&[]));
}
