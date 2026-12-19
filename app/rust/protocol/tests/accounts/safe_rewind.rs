use amble_protocol::generated::agent_control_rpc::AGENT_REWIND_PREVIEW_SCHEMA;
use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA, SESSION_OUTBOUND_MESSAGE_SCHEMA,
};
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

fn request(kind: &str, mode: &str) -> Value {
    json!({ "type": kind, "requestId": "r", "agentId": "a", "messageId": "m", "mode": mode })
}

#[test]
fn preview_is_a_distinct_request_and_conversation_only_legacy_restore_stays_parseable() {
    let preview = accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        request("agent.rewind.preview.request", "files"),
    );
    assert_eq!(preview["type"], "agent.rewind.preview.request");
    let legacy = accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        request("agent.rewind.request", "conversation"),
    );
    assert!(legacy.get("reviewToken").is_none());
}

#[test]
fn protected_restore_preserves_token_and_bounded_preview_bytes_on_the_wire() {
    let parsed = accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        with(
            &request("agent.rewind.request", "files"),
            json!({ "reviewToken": "token" }),
        ),
    );
    assert_eq!(parsed["reviewToken"], "token");
    let preview = json!({
        "reviewToken": "token",
        "files": [{ "path": "file.txt", "current": "AGENT\n", "target": "BASE\n", "revision": "opaque" }],
        "insertions": 1,
        "deletions": 1,
    });
    let response = accepts(
        &SESSION_OUTBOUND_MESSAGE_SCHEMA,
        json!({
            "type": "agent.rewind.preview.response",
            "payload": { "requestId": "r", "agentId": "a", "preview": preview, "error": null },
        }),
    );
    assert_eq!(response["payload"]["preview"], preview);
}

#[test]
fn preview_count_token_and_per_file_bytes_have_finite_wire_bounds() {
    let file = json!({ "path": "file.txt", "current": "", "target": "", "revision": "r" });
    for preview in [
        json!({ "reviewToken": "x".repeat(129), "files": [] }),
        json!({ "reviewToken": "t", "files": vec![file.clone(); 65] }),
        json!({ "reviewToken": "t", "files": [with(&file, json!({ "target": "x".repeat(131_073) }))] }),
    ] {
        rejects(&AGENT_REWIND_PREVIEW_SCHEMA, preview);
    }
}
