//! Counterpart of `stream-engine.snapshot.test.ts`.

use amble_protocol::generated::{remote_desktop, stream_engine, whole_desktop};
use amble_protocol::logic::devices::screen::NATIVE_SNAPSHOT_MAX_BASE64_BYTES;
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn request() -> Value {
    json!({
        "type": "stream.engine.snapshot.request",
        "requestId": "r1",
        "sourceId": "screen:0:0",
        "authorized": true,
        "maxWidth": 1568,
        "maxHeight": 980,
        "quality": 70,
    })
}

#[test]
fn a_bounded_request_is_accepted_by_the_schema_and_the_daemon_to_engine_union() {
    let request = request();
    let schema = &stream_engine::STREAM_ENGINE_SNAPSHOT_REQUEST_SCHEMA;
    assert_eq!(parsed(schema, &request), request);
    let union = &stream_engine::STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA;
    assert_eq!(parsed(union, &request), request);
}

#[test]
fn an_unauthorized_or_unbounded_request_is_rejected() {
    let schema = &stream_engine::STREAM_ENGINE_SNAPSHOT_REQUEST_SCHEMA;
    rejects(schema, &with(&request(), json!({ "authorized": false })));
    rejects(schema, &without(&request(), "authorized"));
    for patch in [
        json!({ "maxWidth": 159 }),
        json!({ "maxWidth": 4097 }),
        json!({ "maxHeight": 4097 }),
        json!({ "quality": 29 }),
        json!({ "quality": 91 }),
        json!({ "sourceId": "" }),
        json!({ "requestId": "x".repeat(201) }),
    ] {
        rejects(schema, &with(&request(), patch));
    }
}

#[test]
fn a_snapshot_is_not_a_valid_host_originated_command_and_a_request_is_not_a_valid_host_reply() {
    let host = &stream_engine::STREAM_ENGINE_HOST_MESSAGE_SCHEMA;
    rejects(host, &request());
    let reply = json!({
        "type": "stream.engine.snapshot.response",
        "payload": {
            "requestId": "r1",
            "sourceId": "screen:0:0",
            "result": {
                "status": "image",
                "format": "jpeg",
                "base64": "AAAA",
                "width": 1568,
                "height": 980,
                "capturedAtMs": 1,
            },
        },
    });
    let schema = &stream_engine::STREAM_ENGINE_SNAPSHOT_RESPONSE_SCHEMA;
    assert_eq!(parsed(schema, &reply), reply);
    assert_eq!(parsed(host, &reply), reply);
    rejects(&stream_engine::STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA, &reply);
}

#[test]
fn results_are_bounded_and_typed_so_a_bad_engine_cannot_make_the_daemon_buffer_without_limit() {
    let schema = &whole_desktop::NATIVE_SNAPSHOT_RESULT_SCHEMA;
    let image = json!({
        "status": "image",
        "format": "jpeg",
        "base64": "A".repeat(NATIVE_SNAPSHOT_MAX_BASE64_BYTES),
        "width": 10,
        "height": 10,
        "capturedAtMs": 0,
    });
    accepts(schema, &image);
    let oversized = "A".repeat(NATIVE_SNAPSHOT_MAX_BASE64_BYTES + 1);
    rejects(schema, &with(&image, json!({ "base64": oversized })));
    rejects(schema, &with(&image, json!({ "format": "png" })));
    rejects(schema, &with(&image, json!({ "width": 0 })));
    let unavailable = |reason| json!({ "status": "unavailable", "reason": reason });
    accepts(schema, &unavailable("permission"));
    rejects(schema, &unavailable("other"));
    let denied = json!({ "status": "denied", "code": "STREAM_REVOKED" });
    accepts(schema, &denied);
}

#[test]
fn the_capability_flag_is_optional_so_older_engines_still_parse() {
    let schema = &remote_desktop::STREAM_HOST_CAPABILITIES_SCHEMA;
    let base = json!({ "encoders": ["software"] });
    accepts(schema, &base);
    let flagged = with(&base, json!({ "nativeSnapshot": true }));
    // The key is part of the shape: it survives stripping and its type is checked.
    assert_eq!(parsed(schema, &flagged)["nativeSnapshot"], true);
    rejects(schema, &with(&base, json!({ "nativeSnapshot": "yes" })));
}
