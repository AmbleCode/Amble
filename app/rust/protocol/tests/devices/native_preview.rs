//! Counterpart of `native-preview.test.ts`.

use amble_protocol::generated::native_preview as schemas;
use amble_protocol::logic::devices::screen::*;
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn open() -> Value {
    json!({
        "type": "lyre.native.open",
        "version": NATIVE_PREVIEW_CHANNEL_VERSION,
        "credential": "credential",
        "target": { "workspaceId": "w", "scriptName": "preview" },
        "targetId": "android:app:debug",
        "grant": "view",
    })
}

fn binding(grant: &str) -> Value {
    json!({
        "projectId": "p",
        "workspaceId": "w",
        "targetId": "t",
        "deviceId": "d",
        "sessionId": "s",
        "grantId": "g",
        "generation": 1,
        "grant": grant,
    })
}

fn keys(value: &Value) -> Vec<&String> {
    value.as_object().expect("object").keys().collect()
}

#[test]
fn native_channel_is_explicitly_versioned_and_carries_no_executable_or_destination() {
    let schema = &schemas::NATIVE_PREVIEW_OPEN_SCHEMA;
    accepts(schema, &open());
    rejects(schema, &without(&open(), "version"));
    for change in [
        json!({ "version": 1 }),
        json!({ "targetId": "../other" }),
        json!({ "credential": "x".repeat(129) }),
        json!({ "port": 5554 }),
        json!({ "executable": "adb" }),
        json!({ "grant": "developer" }),
    ] {
        rejects(schema, &with(&open(), change));
    }
}

#[test]
fn native_replies_require_versioned_admission_and_complete_replay_bindings() {
    rejects(
        &schemas::NATIVE_PREVIEW_OPENED_SCHEMA,
        &json!({ "type": "lyre.native.opened", "sessionId": "s" }),
    );
    let replay = json!({ "sessionId": "s", "grantId": "g", "generation": 1, "sequence": 0 });
    let ack = with(&json!({ "type": "lyre.native.input.ack" }), replay.clone());
    let frame = with(
        &with(&json!({ "type": "lyre.native.frame" }), replay.clone()),
        json!({
            "width": 100,
            "height": 200,
            "codec": "png",
            "byteLength": NATIVE_PREVIEW_FRAME_CHUNK_BYTES + 1,
            "chunkCount": 2,
        }),
    );
    let ack_schema = &schemas::NATIVE_PREVIEW_INPUT_ACK_SCHEMA;
    let frame_schema = &schemas::NATIVE_PREVIEW_FRAME_SCHEMA;
    accepts(ack_schema, &ack);
    accepts(frame_schema, &frame);
    for key in keys(&replay) {
        rejects(ack_schema, &without(&ack, key));
        rejects(frame_schema, &without(&frame, key));
    }
    for patch in [
        json!({ "codec": "desktop" }),
        json!({ "width": 7681 }),
        json!({ "chunkCount": 0 }),
        json!({ "chunkCount": NATIVE_PREVIEW_MAX_FRAME_CHUNKS + 1 }),
        json!({ "byteLength": 0 }),
    ] {
        rejects(frame_schema, &with(&frame, patch));
    }
}

#[test]
fn binding_requires_the_complete_device_project_and_grant_identity() {
    let schema = &schemas::NATIVE_PREVIEW_BINDING_SCHEMA;
    let binding = binding("control");
    accepts(schema, &binding);
    for key in keys(&binding) {
        rejects(schema, &without(&binding, key));
    }
    rejects(schema, &with(&binding, json!({ "generation": 0 })));
}

#[test]
#[allow(clippy::assertions_on_constants)]
fn v3_framing_keeps_the_frame_budget_with_fewer_larger_chunk_records() {
    assert!(NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES > NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES);
    assert_eq!(
        NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES - NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES,
        NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_BYTES
    );
    let v2_chunks = NATIVE_PREVIEW_MAX_FRAME_BYTES.div_ceil(NATIVE_PREVIEW_FRAME_CHUNK_BYTES);
    let v3_chunks = NATIVE_PREVIEW_MAX_FRAME_BYTES.div_ceil(NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES);
    assert!(v3_chunks < v2_chunks);
}

#[test]
fn v3_open_and_opened_shapes_are_gated_by_version_and_record_size() {
    let version = json!({ "version": NATIVE_PREVIEW_FRAME_V3_VERSION });
    let v3_open = with(&open(), version);
    rejects(&schemas::NATIVE_PREVIEW_OPEN_SCHEMA, &v3_open);
    accepts(&schemas::NATIVE_PREVIEW_OPEN_V3_SCHEMA, &v3_open);
    rejects(
        &schemas::NATIVE_PREVIEW_OPEN_ANY_SCHEMA,
        &with(&v3_open, json!({ "frameFlow": "v3" })),
    );

    let v3_opened = json!({
        "type": "lyre.native.opened",
        "version": NATIVE_PREVIEW_FRAME_V3_VERSION,
        "binding": binding("view"),
        "viewport": { "width": 400, "height": 800 },
        "frameChunkRecordBytes": NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
    });
    let opened = &schemas::NATIVE_PREVIEW_OPENED_V3_SCHEMA;
    accepts(opened, &v3_opened);
    let small = json!({ "frameChunkRecordBytes": NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES });
    rejects(opened, &with(&v3_opened, small));
    let old = json!({ "version": NATIVE_PREVIEW_CHANNEL_VERSION });
    rejects(
        &schemas::NATIVE_PREVIEW_OPENED_ANY_SCHEMA,
        &with(&v3_opened, old),
    );
}

#[test]
fn a_v3_same_frame_reply_carries_the_replay_binding_but_no_payload() {
    let replay = json!({ "sessionId": "s", "grantId": "g", "generation": 1, "sequence": 3 });
    let same = with(
        &with(&json!({ "type": "lyre.native.frame.same" }), replay.clone()),
        json!({ "width": 100, "height": 200, "codec": "png" }),
    );
    let schema = &schemas::NATIVE_PREVIEW_FRAME_SAME_SCHEMA;
    accepts(schema, &same);
    let payload = json!({ "byteLength": 1, "chunkCount": 1 });
    rejects(schema, &with(&same, payload));
    for key in keys(&replay) {
        rejects(schema, &without(&same, key));
    }
}
