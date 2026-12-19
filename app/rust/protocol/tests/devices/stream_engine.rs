//! Counterpart of `stream-engine.test.ts`.
//!
//! `Schema.omit({ key })` models the previous release's schema, which strips the key: here the
//! key is removed before the current schema parses.

use amble_protocol::generated::stream_engine as schemas;
use serde_json::json;

use crate::direct_input::support::*;

#[test]
fn privileged_launch_accepts_resolved_host_context_and_rejects_raw_viewer_document_context() {
    let schema = &schemas::STREAM_ENGINE_LAUNCH_REQUEST_SCHEMA;
    let request = json!({
        "type": "stream.engine.launch.request",
        "requestId": "launch",
        "sourceId": "saved",
    });
    assert_eq!(parsed(schema, &request), request);
    let document = json!({
        "projectId": "cad",
        "kind": "file",
        "projectRoot": "/approved",
        "absolutePath": "/approved/a.blend",
    });
    let resolved = with(&request, json!({ "resolvedDocument": document }));
    assert_eq!(parsed(schema, &resolved)["resolvedDocument"], document);
    let raw = json!({ "document": { "projectId": "cad", "relativePath": "a.blend" } });
    rejects(schema, &with(&request, raw));
    let extra = with(&document, json!({ "args": ["--python"] }));
    rejects(
        schema,
        &with(&request, json!({ "resolvedDocument": extra })),
    );
}

#[test]
fn video_preference_is_bounded_and_absent_on_previous_engine_messages() {
    let schema = &schemas::STREAM_ENGINE_OPEN_REQUEST_SCHEMA;
    let old = json!({
        "type": "stream.engine.open.request",
        "requestId": "open",
        "sessionId": "session",
        "sourceId": "screen",
        "grant": "view",
    });
    assert_eq!(parsed(schema, &old).get("videoPreference"), None);
    let motion = with(&old, json!({ "videoPreference": "motion" }));
    assert_eq!(parsed(schema, &motion)["videoPreference"], "motion");
    rejects(schema, &with(&old, json!({ "videoPreference": "unsafe" })));
    assert_eq!(parsed(schema, &without(&motion, "videoPreference")), old);
}

#[test]
fn registration_carries_bounded_sources_and_host_capabilities() {
    let value = parsed(
        &schemas::STREAM_ENGINE_REGISTER_REQUEST_SCHEMA,
        &json!({
            "type": "stream.engine.register.request",
            "requestId": "register-1",
            "sources": [{ "sourceId": "unity-game", "kind": "unity-project", "title": "My Game" }],
            "capabilities": { "encoders": ["nvenc", "software"], "softwareFallback": true },
        }),
    );
    assert_eq!(value["sources"].as_array().map(Vec::len), Some(1));
    let encoders = &value["capabilities"]["encoders"];
    assert_eq!(*encoders, json!(["nvenc", "software"]));
}

#[test]
fn open_requests_keep_sources_opaque_and_responses_reuse_phase_a_results() {
    rejects(
        &schemas::STREAM_ENGINE_OPEN_REQUEST_SCHEMA,
        &json!({
            "type": "stream.engine.open.request",
            "requestId": "open-1",
            "sessionId": "engine-1",
            "sourceId": "C:/Users/me/project",
            "grant": "view",
        }),
    );
    let response = parsed(
        &schemas::STREAM_ENGINE_OPEN_RESPONSE_SCHEMA,
        &json!({
            "type": "stream.engine.open.response",
            "payload": {
                "requestId": "open-1",
                "sessionId": "engine-1",
                "result": { "status": "denied", "code": "STREAM_UNAVAILABLE" },
            },
        }),
    );
    let denied = json!({ "status": "denied", "code": "STREAM_UNAVAILABLE" });
    assert_eq!(response["payload"]["result"], denied);
}

#[test]
fn the_host_union_accepts_engine_bound_messages_and_refuses_daemon_commands() {
    let schema = &schemas::STREAM_ENGINE_HOST_MESSAGE_SCHEMA;
    accepts(
        schema,
        &json!({
            "type": "stream.engine.ended",
            "payload": { "sessionId": "engine-1", "reason": "source-ended" },
        }),
    );
    accepts(
        schema,
        &json!({
            "type": "stream.engine.signal",
            "payload": { "sessionId": "engine-1", "signal": { "kind": "offer", "sdp": "v=0" } },
        }),
    );
    rejects(
        schema,
        &json!({ "type": "stream.engine.stop", "payload": { "sessionId": "engine-1" } }),
    );
}

#[test]
fn the_daemon_union_accepts_commands_and_refuses_engine_bound_messages() {
    let schema = &schemas::STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA;
    let stop = parsed(
        schema,
        &json!({ "type": "stream.engine.stop", "payload": { "sessionId": "engine-1" } }),
    );
    assert_eq!(stop["type"], "stream.engine.stop");
    accepts(
        schema,
        &json!({
            "type": "stream.engine.signal",
            "payload": { "sessionId": "engine-1", "signal": { "kind": "answer", "sdp": "v=0" } },
        }),
    );
    rejects(
        schema,
        &json!({
            "type": "stream.engine.register.request",
            "requestId": "register-1",
            "sources": [],
            "capabilities": { "encoders": ["software"] },
        }),
    );
}

#[test]
fn engine_create_accepts_only_the_explicit_automatic_marker() {
    let schema = &schemas::STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA;
    let create = |mode| {
        json!({
            "type": "stream.engine.virtual.create.request",
            "requestId": "virtual-auto",
            "mode": mode,
        })
    };
    accepts(schema, &create(json!({ "kind": "automatic" })));
    let sized = json!({ "kind": "automatic", "width": 1920 });
    rejects(schema, &create(sized));
}

#[test]
fn lock_screen_consent_is_optional_boolean_and_only_valid_in_daemon_commands() {
    let schema = &schemas::STREAM_ENGINE_INPUT_REQUEST_SCHEMA;
    let legacy = json!({
        "type": "stream.engine.input.request",
        "requestId": "input",
        "sessionId": "session",
        "event": { "kind": "key", "key": "a" },
    });
    assert_eq!(parsed(schema, &legacy).get("allowLockedDesktop"), None);
    let consented = with(&legacy, json!({ "allowLockedDesktop": true }));
    assert_eq!(parsed(schema, &consented)["allowLockedDesktop"], true);
    let text = json!({ "allowLockedDesktop": "true" });
    rejects(schema, &with(&legacy, text));
    rejects(&schemas::STREAM_ENGINE_HOST_MESSAGE_SCHEMA, &consented);
    // The previous engine schema strips additive fields; it retains its locked-input refusal.
    let stripped = without(&consented, "allowLockedDesktop");
    assert_eq!(parsed(schema, &stripped), legacy);
}
