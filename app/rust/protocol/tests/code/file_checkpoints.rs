//! `src/file-checkpoints.test.ts`.

use amble_protocol::generated::file_checkpoints::{
    FILE_CHECKPOINT_REQUEST_SCHEMA as REQUEST, FILE_CHECKPOINT_RESULT_SCHEMA as RESULT,
};
use serde_json::{json, Value};

use crate::support::*;

const CHECKPOINT: &str = "550e8400-e29b-41d4-a716-446655440000";

/// TS: restores require an explicit current revision and opaque checkpoint ID
#[test]
fn restores_need_a_revision_and_opaque_id() {
    let request = |operation: Value| {
        json!({
            "type": "fs.file.checkpoint.request", "requestId": "test", "cwd": "/project",
            "path": "main.ts", "operation": operation,
        })
    };
    assert_rejects(
        &REQUEST,
        &request(json!({ "action": "restore", "checkpointId": CHECKPOINT })),
    );
    assert_rejects(
        &REQUEST,
        &request(json!({
            "action": "restore", "checkpointId": "../../secret", "expectedRevision": "revision",
        })),
    );
    assert_accepts(
        &REQUEST,
        &request(json!({
            "action": "restore", "checkpointId": CHECKPOINT, "expectedRevision": "revision",
        })),
    );
}

/// TS: history responses reject oversized content and checkpoint collections
#[test]
fn history_responses_are_bounded() {
    let checkpoint = json!({
        "id": CHECKPOINT, "createdAt": "2026-09-09", "action": "milestone", "size": 0,
        "validation": "not-run",
    });
    assert_rejects(
        &RESULT,
        &json!({ "status": "listed", "checkpoints": vec![checkpoint.clone(); 21] }),
    );
    assert_rejects(
        &RESULT,
        &json!({
            "status": "read", "checkpoint": checkpoint, "content": "x".repeat(128 * 1024 + 1),
        }),
    );
}
