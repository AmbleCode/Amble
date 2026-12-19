//! `src/project-review.test.ts`.

use amble_protocol::generated::project_review::{
    PROJECT_REVIEW_REQUEST_SCHEMA as REQUEST, REVIEW_PRESET_SCHEMA as PRESET,
    REVIEW_SOURCE_PATH_SCHEMA as SOURCE_PATH,
};
use serde_json::{json, Value};

use crate::support::*;

fn preset() -> Value {
    json!({
        "id": "review", "version": 1, "title": "Review", "instructions": "Check the project",
        "instructionFiles": ["AGENTS.md"], "documents": [], "decisions": [],
        "checks": [{ "kind": "lint", "scriptName": "lint" }],
    })
}

/// TS: bounded review preset is versioned and rejects unsafe paths or executable payloads
#[test]
fn presets_reject_unsafe_paths_and_payloads() {
    assert_accepts(&PRESET, &preset());
    for file in [
        "../AGENTS.md",
        "/etc/passwd",
        "docs/../rules.md",
        ".env",
        "docs/private-key.md",
        "node_modules/rules.md",
        "docs/run.sh",
        "C:/rules.md",
    ] {
        assert_rejects(&SOURCE_PATH, &json!(file));
    }
    let check = &preset()["checks"][0];
    for checks in [
        json!([{ "kind": "lint", "scriptName": "lint; rm" }]),
        json!([check, check]),
    ] {
        assert_rejects(&PRESET, &with(&preset(), json!({ "checks": checks })));
    }
}

/// TS: request requires exact workspace/directory and source is limited to qualified base or worktree
#[test]
fn requests_name_an_exact_workspace_and_source() {
    let request = json!({
        "type": "workspace.project_review.request", "requestId": "request",
        "workspaceId": "workspace", "cwd": "project",
        "input": { "action": "load", "source": "base" },
    });
    assert_accepts(&REQUEST, &request);
    assert_rejects(
        &REQUEST,
        &with(
            &request,
            json!({ "input": { "action": "load", "source": "feature-branch" } }),
        ),
    );
    assert_rejects(&REQUEST, &with(&request, json!({ "workspaceId": "" })));
}
