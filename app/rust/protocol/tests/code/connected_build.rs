//! `src/connected-build.test.ts`.

use amble_protocol::generated::connected_build::{
    CONNECTED_BUILD_MANIFEST_SCHEMA as MANIFEST, CONNECTED_BUILD_REQUEST_SCHEMA as REQUEST,
    CONNECTED_BUILD_RESPONSE_SCHEMA as RESPONSE,
};
use serde_json::{json, Value};

use crate::support::*;

// `CONNECTED_BUILD_LIMITS` in the TypeScript.
const TOTAL_BYTES: u64 = 64 * 1024 * 1024;
const CHUNK_BYTES: usize = 64 * 1024;

fn peer(server: &str, project: &str, workspace: &str) -> Value {
    json!({ "serverId": server, "projectId": project, "workspaceId": workspace })
}

fn manifest() -> Value {
    json!({
        "version": 1,
        "source": peer("windows", "source-project", "source-workspace"),
        "target": peer("mac", "target-project", "target-workspace"),
        "files": [{ "path": "ios/App.swift", "bytes": 8, "sha256": "a".repeat(64), "mode": 0o644 }],
        "totalBytes": 8,
    })
}

fn request(workspace: &str, action: Value) -> Value {
    json!({
        "type": "connected.build.request", "requestId": "request", "workspaceId": workspace,
        "action": action,
    })
}

/// TS: admits native source manifests and fixed operations without commands or roots
#[test]
fn admits_manifests_and_fixed_operations() {
    let review = json!({ "kind": "review", "manifest": manifest(), "digest": "b".repeat(64) });
    assert_accepts(&REQUEST, &request("target-workspace", review));
    for extra in [
        json!({ "root": "/tmp" }),
        json!({ "command": "xcodebuild" }),
        json!({ "env": { "TOKEN": "value" } }),
        json!({ "principalId": "owner" }),
    ] {
        let capture = with(
            &json!({ "kind": "capture", "target": manifest()["target"] }),
            extra,
        );
        assert_rejects(&REQUEST, &request("target-workspace", capture));
    }
}

/// TS: bounds manifests, chunks and executable modes
#[test]
fn bounds_manifests_chunks_and_modes() {
    let file = with(&manifest()["files"][0], json!({ "mode": 0o777 }));
    assert_rejects(&MANIFEST, &with(&manifest(), json!({ "files": [file] })));
    assert_rejects(
        &MANIFEST,
        &with(&manifest(), json!({ "totalBytes": TOTAL_BYTES + 1 })),
    );
    let chunk = json!({
        "kind": "chunk", "transferId": "transfer", "path": "file", "offset": 0,
        "contentBase64": "x".repeat(CHUNK_BYTES * 2),
    });
    assert_rejects(&REQUEST, &request("workspace", chunk));
}

/// TS: requires explicit confirmation and rejects extra response disclosures
#[test]
fn requires_confirmation_and_refuses_disclosures() {
    let commit = json!({ "kind": "commit", "transferId": "transfer" });
    assert_rejects(&REQUEST, &request("workspace", commit));
    assert_rejects(
        &RESPONSE,
        &json!({
            "type": "connected.build.response",
            "payload": {
                "requestId": "request", "workspaceId": "workspace",
                "result": {
                    "kind": "failed", "code": "CONNECTED_BUILD_DENIED", "stderr": "private",
                },
            },
        }),
    );
}
