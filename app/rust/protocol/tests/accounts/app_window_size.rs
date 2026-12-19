use amble_protocol::generated::remote_desktop::{
    STREAM_SESSION_OPEN_RESULT_SCHEMA, STREAM_SESSION_RESIZE_REQUEST_SCHEMA, STREAM_SOURCE_SCHEMA,
    STREAM_WINDOW_SIZE_REQUEST_SCHEMA,
};
use amble_protocol::generated::stream_engine::{
    STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA, STREAM_ENGINE_HOST_MESSAGE_SCHEMA,
};
use serde_json::json;

use crate::{accepts, rejects};

#[test]
fn window_sizing_is_optional_for_previous_clients_hosts_and_app_sources() {
    let source = accepts(
        &STREAM_SOURCE_SCHEMA,
        json!({ "sourceId": "app", "kind": "command", "title": "App" }),
    );
    assert!(source.get("windowResize").is_none());
    let opened = accepts(
        &STREAM_SESSION_OPEN_RESULT_SCHEMA,
        json!({
            "status": "opened",
            "sessionId": "s",
            "sourceId": "app",
            "grant": "view",
            "encoder": "software",
        }),
    );
    assert!(opened.get("windowResize").is_none());
}

#[test]
fn all_preset_orientations_and_restore_have_bounded_structural_wire_shapes() {
    for (width, height) in [(640, 360), (1280, 720), (1920, 1080), (3840, 2160)] {
        for (width, height) in [(width, height), (height, width)] {
            accepts(
                &STREAM_WINDOW_SIZE_REQUEST_SCHEMA,
                json!({ "kind": "resize", "width": width, "height": height }),
            );
        }
    }
    assert_eq!(
        accepts(
            &STREAM_WINDOW_SIZE_REQUEST_SCHEMA,
            json!({ "kind": "restore" })
        ),
        json!({ "kind": "restore" })
    );
    // TypeScript also refuses Infinity and NaN, which JSON cannot carry; they arrive as null.
    for invalid in [
        json!(0),
        json!(159),
        json!(7681),
        json!(1.5),
        json!(null),
        json!("390"),
    ] {
        rejects(
            &STREAM_WINDOW_SIZE_REQUEST_SCHEMA,
            json!({ "kind": "resize", "width": invalid, "height": 844 }),
        );
    }
    rejects(
        &STREAM_WINDOW_SIZE_REQUEST_SCHEMA,
        json!({ "kind": "restore", "width": 390 }),
    );
    rejects(
        &STREAM_WINDOW_SIZE_REQUEST_SCHEMA,
        json!({ "kind": "resize", "width": 390, "height": 844, "rawSourceId": "window:3:0" }),
    );
}

#[test]
fn viewer_and_engine_resize_messages_preserve_host_measured_dimensions_and_denial_codes() {
    let size = json!({ "kind": "resize", "width": 390, "height": 844 });
    let viewer = accepts(
        &STREAM_SESSION_RESIZE_REQUEST_SCHEMA,
        json!({
            "type": "stream.session.resize.request",
            "requestId": "r",
            "sessionId": "s",
            "size": size,
        }),
    );
    assert_eq!(viewer["size"], size);
    let engine = accepts(
        &STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA,
        json!({
            "type": "stream.engine.resize.request",
            "requestId": "r",
            "sessionId": "s",
            "size": size,
        }),
    );
    assert_eq!(engine["size"], size);
    for result in [
        json!({ "status": "applied", "width": 640, "height": 800 }),
        json!({ "status": "denied", "code": "STREAM_RESIZE_CHANGED" }),
    ] {
        let response = accepts(
            &STREAM_ENGINE_HOST_MESSAGE_SCHEMA,
            json!({
                "type": "stream.engine.resize.response",
                "payload": { "requestId": "r", "sessionId": "s", "result": result },
            }),
        );
        assert_eq!(response["payload"]["result"], result);
    }
}
