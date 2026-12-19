//! `src/local-file-import.test.ts`.

use amble_protocol::generated::host_session_rpc::FILE_IMPORT_REQUEST_SCHEMA as IMPORT;
use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO, SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND,
    SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use serde_json::{json, Value};

use crate::support::*;

const BYTES_LIMIT: usize = 8 * 1024 * 1024;

fn request() -> Value {
    json!({
        "type": "fs.file.import.request", "cwd": "/project", "path": "assets/image.bin",
        "contentBase64": "AP+A", "expectedRevision": null, "requestId": "import-1",
    })
}

/// `Buffer.alloc(length).toString("base64")`.
fn base64_zeros(length: usize) -> String {
    let padding = (3 - length % 3) % 3;
    "A".repeat(length.div_ceil(3) * 4 - padding) + &"=".repeat(padding)
}

/// TS: combined union accepts imports and retains existing file creation and writer messages
#[test]
fn union_accepts_imports_and_previous_writers() {
    assert_unchanged(&INBOUND, &request());
    for previous in [
        json!({
            "type": "fs.entry.create.request", "cwd": "/project", "parentPath": ".",
            "name": "old.txt", "kind": "file", "requestId": "legacy-create",
        }),
        json!({
            "type": "fs.file.write.request", "cwd": "/project", "path": "old.txt",
            "content": "old-client", "expectedModifiedAt": "2026-10-02T00:00:00.000Z",
            "requestId": "legacy-write",
        }),
    ] {
        assert_accepts(&INBOUND, &previous);
    }
}

/// TS: older server info without import capability stays parseable and cannot imply import support
#[test]
#[ignore = "needs messages.transform.c9e215dc1f, ported with the messages domain"]
fn older_server_info_implies_no_import_support() {
    let old = parsed(
        &SERVER_INFO,
        &json!({
            "status": "server_info", "serverId": "old-host", "features": { "fsEntryOps": true },
        }),
    );
    assert!(old["features"]["localFileImport"] != true);
    let new = parsed(
        &SERVER_INFO,
        &json!({
            "status": "server_info", "serverId": "new-host",
            "features": { "localFileImport": true, "workspaceNotificationPreferences": true },
        }),
    );
    assert_eq!(new["features"]["localFileImport"], true);
}

/// TS: base64 boundary accepts 8 MiB and rejects larger encoded frames
#[test]
fn base64_boundary_is_eight_mebibytes() {
    let exact = base64_zeros(BYTES_LIMIT);
    assert_eq!(exact.len(), 11_184_812);
    let content = |data: &str| with(&request(), json!({ "contentBase64": data }));
    assert_accepts(&IMPORT, &content(&exact));
    assert_rejects(&INBOUND, &content(&base64_zeros(BYTES_LIMIT + 2)));
    // One extra decoded byte has the same padded length; the filesystem owner must deny it.
    assert_eq!(base64_zeros(BYTES_LIMIT + 1).len(), exact.len());
    let frame = json!({ "type": "session", "message": content(&exact) });
    assert!(frame.to_string().len() < 16 * 1024 * 1024);
}

/// TS: compiled current outbound union accepts %s import replies
#[test]
fn outbound_union_accepts_import_replies() {
    for status in ["imported", "exists", "conflict", "error"] {
        let message = json!({
            "type": "fs.file.import.response",
            "payload": {
                "requestId": request()["requestId"], "status": status,
                "revision": if status == "exists" { json!("reviewed") } else { Value::Null },
                "error": if status == "error" { json!("FILE_IMPORT_DENIED") } else { Value::Null },
            },
        });
        assert_accepts(&OUTBOUND, &message);
        assert_outbound(&session(message), true);
    }
}

/// TS: current union rejects malformed revisions and unknown import outcomes
#[test]
fn rejects_malformed_revisions_and_unknown_outcomes() {
    assert_rejects(
        &IMPORT,
        &with(&request(), json!({ "expectedRevision": 42 })),
    );
    assert_rejects(
        &IMPORT,
        &with(&request(), json!({ "expectedRevision": UNDEFINED })),
    );
    assert_rejects(
        &OUTBOUND,
        &json!({
            "type": "fs.file.import.response",
            "payload": { "requestId": "x", "status": "success", "revision": null, "error": null },
        }),
    );
}
