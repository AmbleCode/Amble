use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA, SESSION_OUTBOUND_MESSAGE_SCHEMA,
    SHARED_QUEUE_EDIT_REQUEST_SCHEMA, SHARED_QUEUE_SEND_REQUEST_SCHEMA,
};
use amble_protocol::generated::shared_queue::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

fn send(expected: &str) -> Value {
    json!({
        "type": "shared.queue.send.request",
        "requestId": "send",
        "sourceId": "phone",
        "agentId": "agent",
        "itemId": "message",
        "expectedText": expected,
    })
}

fn retired() -> Value {
    json!([{ "sourceId": "phone", "agentId": "agent", "id": "message" }])
}

#[test]
fn selected_send_carries_bounded_identity_and_text_with_the_existing_retirement_snapshot() {
    let request = send("before");
    assert_eq!(
        accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, request.clone()),
        request
    );
    rejects(
        &SHARED_QUEUE_SEND_REQUEST_SCHEMA,
        with(&request, json!({ "expectedText": "x".repeat(100_001) })),
    );
    rejects(
        &SHARED_QUEUE_SEND_REQUEST_SCHEMA,
        with(&request, json!({ "itemId": "" })),
    );
    let response = accepts(
        &SESSION_OUTBOUND_MESSAGE_SCHEMA,
        json!({
            "type": "shared.queue.send.response",
            "payload": {
                "requestId": "send",
                "sourceId": "host",
                "revision": 1,
                "entries": [],
                "retired": retired(),
            },
        }),
    );
    assert_eq!(response["type"], "shared.queue.send.response");
}

#[test]
fn shared_queue_accepts_cross_developer_cancellation_requests() {
    let parsed = accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        json!({
            "type": "shared_queue_cancel_request",
            "requestId": "request",
            "sourceId": "phone",
            "agentId": "agent",
            "itemId": "message",
        }),
    );
    assert_eq!(parsed["type"], "shared_queue_cancel_request");
    assert_eq!(parsed["sourceId"], "phone");
}

fn edit(expected: &str, text: &str) -> Value {
    json!({
        "type": "shared_queue_edit_request",
        "requestId": "edit",
        "sourceId": "phone",
        "agentId": "agent",
        "itemId": "message",
        "expectedText": expected,
        "text": text,
    })
}

#[test]
fn queued_edit_carries_a_bounded_compare_and_set_text_request_without_attachments() {
    let parsed = accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, edit("before", "after"));
    assert_eq!(parsed["type"], "shared_queue_edit_request");
    assert_eq!(parsed["text"], "after");
    rejects(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        edit("before", &"x".repeat(100_001)),
    );
}

#[test]
fn shared_queue_snapshots_carry_bounded_retirement_acknowledgements() {
    let parsed = accepts(
        &SHARED_QUEUE_SNAPSHOT_SCHEMA,
        json!({ "revision": 2, "entries": [], "retired": retired() }),
    );
    assert_eq!(parsed["retired"], retired());
}

#[test]
fn shared_queue_snapshots_mark_host_staged_attachments() {
    let parsed = accepts(
        &SHARED_QUEUE_SNAPSHOT_SCHEMA,
        json!({
            "revision": 3,
            "entries": [{
                "id": "message",
                "text": "do the work",
                "attachmentCount": 1,
                "agentId": "agent",
                "workspaceId": "workspace",
                "agentLabel": "Conversation",
                "sourceId": "phone",
                "sourceLabel": "Phone",
                "order": 1,
                "online": false,
                "staged": true,
            }],
        }),
    );
    assert_eq!(parsed["entries"][0]["staged"], true);
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn shared_queue_stage_requests_carry_the_validated_attachment_payload() {
    let parsed = accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        json!({
            "type": "shared_queue_stage_request",
            "requestId": "request",
            "agentId": "agent",
            "itemId": "message",
            "sourceId": "phone",
            "sourceLabel": "Phone",
            "text": "do the work",
            "images": [{ "data": "aGVsbG8=", "mimeType": "image/png" }],
            "attachments": [{ "type": "text", "mimeType": "text/plain", "text": "context" }],
        }),
    );
    assert_eq!(parsed["type"], "shared_queue_stage_request");
    assert_eq!(parsed["itemId"], "message");
}

#[test]
fn old_queue_edits_stay_valid_and_composer_holds_are_additive_and_bounded() {
    let edit = edit("original", "edited");
    let schema = &SHARED_QUEUE_EDIT_REQUEST_SCHEMA;
    assert_eq!(accepts(schema, edit.clone()), edit);
    let held = accepts(
        schema,
        with(
            &edit,
            json!({ "holdForEditing": true, "editorLabel": "Laptop" }),
        ),
    );
    assert_eq!(held["holdForEditing"], true);
    assert_eq!(held["editorLabel"], "Laptop");
    rejects(
        schema,
        with(&edit, json!({ "editorLabel": "x".repeat(65) })),
    );
}

#[test]
fn queue_summaries_preserve_the_original_name_and_host_editing_attribution() {
    let entry = json!({
        "id": "message",
        "text": "edited",
        "attachmentCount": 0,
        "agentId": "agent",
        "workspaceId": "workspace",
        "agentLabel": "Chat",
        "sourceId": "phone",
        "sourceLabel": "Phone",
        "order": 1,
        "online": false,
        "heldForEditing": true,
        "editedBy": { "deviceLabel": "Laptop", "timestamp": 1_791_468_000_000_u64 },
    });
    assert_eq!(accepts(&SHARED_QUEUE_ENTRY_SCHEMA, entry.clone()), entry);
    rejects(
        &SHARED_QUEUE_ENTRY_SCHEMA,
        with(
            &entry,
            json!({ "editedBy": { "deviceLabel": "Laptop", "timestamp": -1 } }),
        ),
    );
}

#[test]
fn selected_shared_sends_preserve_old_defaults_and_carry_explicit_steer_intent() {
    let send = send("original");
    let schema = &SHARED_QUEUE_SEND_REQUEST_SCHEMA;
    assert_eq!(accepts(schema, send.clone()), send);
    let steer = accepts(
        schema,
        with(&send, json!({ "activeTurnBehavior": "steer" })),
    );
    assert_eq!(steer["activeTurnBehavior"], "steer");
    rejects(
        schema,
        with(&send, json!({ "activeTurnBehavior": "queue" })),
    );
}
