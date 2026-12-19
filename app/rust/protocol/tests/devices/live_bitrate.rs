//! Counterpart of `live-bitrate.test.ts`.

use amble_protocol::generated::{messages, remote_desktop, stream_engine, whole_desktop};
use serde_json::json;

use crate::direct_input::support::*;

#[test]
fn additive_request_is_bounded_automatic_is_explicit_and_old_descriptors_remain_valid() {
    let request = json!({
        "type": "stream.desktop.bitrate.request",
        "requestId": "r",
        "sessionId": "s",
        "maxBitrateKbps": null,
    });
    accepts(&messages::SESSION_INBOUND_MESSAGE_SCHEMA, &request);
    let bitrate = &whole_desktop::STREAM_DESKTOP_BITRATE_REQUEST_SCHEMA;
    for value in [json!(999), json!(50_001), json!(1_000.1)] {
        rejects(bitrate, &with(&request, json!({ "maxBitrateKbps": value })));
    }
    // NaN is not a JSON value, so it cannot reach the Rust schema at all.
    assert!(serde_json::Number::from_f64(f64::NAN).is_none());
    assert!(serde_json::from_str::<serde_json::Value>("NaN").is_err());
    // undefined: the key is missing.
    rejects(bitrate, &without(&request, "maxBitrateKbps"));
    let legacy = parsed(
        &whole_desktop::STREAM_DESKTOP_SESSION_SCHEMA,
        &json!({ "sessionId": "s", "protocol": "native", "grant": "desktop-view" }),
    );
    assert_eq!(legacy.get("liveBitrateUpdate"), None);
}

#[test]
fn both_authenticated_bridge_directions_and_public_result_preserve_effective_ceiling_semantics() {
    let result = json!({
        "status": "applied",
        "maxBitrateKbps": 20_000,
        "effectiveMaxBitrateKbps": 8_000,
    });
    assert_eq!(
        parsed(&remote_desktop::STREAM_BITRATE_RESULT_SCHEMA, &result),
        result
    );
    accepts(
        &messages::SESSION_OUTBOUND_MESSAGE_SCHEMA,
        &json!({
            "type": "stream.desktop.bitrate.response",
            "payload": { "requestId": "r", "result": result },
        }),
    );
    accepts(
        &stream_engine::STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA,
        &json!({
            "type": "stream.engine.bitrate.request",
            "requestId": "r",
            "sessionId": "s",
            "maxBitrateKbps": 20_000,
        }),
    );
    accepts(
        &stream_engine::STREAM_ENGINE_HOST_MESSAGE_SCHEMA,
        &json!({
            "type": "stream.engine.bitrate.response",
            "payload": { "requestId": "r", "sessionId": "s", "result": result },
        }),
    );
}
