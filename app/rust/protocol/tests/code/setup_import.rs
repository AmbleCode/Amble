//! `src/setup-import.test.ts`.

use amble_protocol::generated::setup_import::{
    SETUP_IMPORT_APPLY_REQUEST_SCHEMA as APPLY, SETUP_IMPORT_REQUEST_SCHEMA as REQUEST,
};
use serde_json::{json, Value};

use crate::support::*;

fn request() -> Value {
    json!({
        "projectId": "project-1", "kind": "skill", "namespace": "review", "target": "agents",
        "source": "Selected local files",
        "files": [{
            "path": "SKILL.md",
            "content": "---\nname: review\ndescription: Review changes\n---\nReview carefully.",
        }],
    })
}

/// TS: accepts bounded reviewed packages and refuses unknown fields
#[test]
fn accepts_reviewed_packages_only() {
    assert_accepts(&REQUEST, &request());
    assert_rejects(
        &REQUEST,
        &with(&request(), json!({ "credentials": "secret" })),
    );
    assert_accepts(
        &REQUEST,
        &with(&request(), json!({ "kind": "mcp-reference" })),
    );
}

/// TS: bounds actual UTF-8 bytes instead of accepting oversized multibyte files
#[test]
fn bounds_utf8_bytes() {
    let files = json!([{ "path": "SKILL.md", "content": "\u{754c}".repeat(50_000) }]);
    assert_rejects(&REQUEST, &with(&request(), json!({ "files": files })));
    let files: Vec<_> = (0..5)
        .map(|i| json!({ "path": format!("reference-{i}.md"), "content": "a".repeat(128 * 1024) }))
        .collect();
    assert_rejects(&REQUEST, &with(&request(), json!({ "files": files })));
}

/// TS: accepts unique native install targets for one reviewed skill
#[test]
fn accepts_unique_install_targets() {
    let targets = |targets: Value| with(&request(), json!({ "targets": targets }));
    assert_accepts(&REQUEST, &targets(json!(["agents", "claude"])));
    for invalid in [
        json!(["agents", "agents"]),
        json!([]),
        json!(["agents", "unknown"]),
    ] {
        assert_rejects(&REQUEST, &targets(invalid));
    }
}

/// TS: apply requires an exact reviewed revision and bounded namespace
#[test]
fn apply_needs_the_reviewed_revision() {
    let apply = json!({
        "type": "agent.skills.import.apply.request", "requestId": "request-1",
        "request": request(), "expectedRevision": "a".repeat(64),
    });
    assert_accepts(&APPLY, &apply);
    assert_rejects(&APPLY, &with(&apply, json!({ "expectedRevision": "old" })));
    assert_rejects(
        &REQUEST,
        &with(&request(), json!({ "namespace": "../another-project" })),
    );
}
