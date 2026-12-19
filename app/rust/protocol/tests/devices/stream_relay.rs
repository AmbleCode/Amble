//! Counterpart of `stream-relay.test.ts`.

use amble_protocol::generated::{remote_desktop, stream_relay as schemas};
use serde_json::json;

use crate::direct_input::support::*;

#[test]
fn accepts_a_minimal_open_request_with_opaque_source_and_explicit_grant() {
    let value = parsed(
        &schemas::STREAM_RELAY_ADMISSION_SCHEMA,
        &json!({
            "type": "lyre.stream.open",
            "credential": "device-credential",
            "sourceId": "unity-my-game",
            "grant": "view",
        }),
    );
    assert_eq!(value["type"], "lyre.stream.open");
}

#[test]
fn relay_denials_reuse_the_phase_a_denial_codes_unchanged() {
    for code in [
        "STREAM_ACCESS_DENIED",
        "STREAM_INPUT_DENIED",
        "STREAM_REVOKED",
    ] {
        let denial = parsed(
            &schemas::STREAM_RELAY_DENIAL_SCHEMA,
            &json!({ "type": "lyre.stream.denied", "code": code }),
        );
        let schema = &remote_desktop::STREAM_DENIAL_CODE_SCHEMA;
        assert_eq!(parsed(schema, &denial["code"]), code);
    }
}

#[test]
fn lease_carries_an_opaque_token_with_an_optional_grant_hint() {
    let schema = &schemas::STREAM_RELAY_LEASE_SCHEMA;
    let lease = parsed(
        schema,
        &json!({ "token": "opaque-token", "expiresAt": 123456, "grant": "view" }),
    );
    assert_eq!(lease["token"], "opaque-token");
    // Optional grant keeps old relay readers parsing: absence still parses.
    let old = parsed(schema, &json!({ "token": "opaque-token", "expiresAt": 1 }));
    assert_eq!(old.get("grant"), None);
}

#[test]
fn rejects_unknown_relay_message_types_without_affecting_preview_messages() {
    let schema = &schemas::STREAM_RELAY_ADMISSION_SCHEMA;
    rejects(schema, &json!({ "type": "lyre.preview.open" }));
    rejects(schema, &json!({ "type": "lyre.stream.unknown" }));
}

#[test]
fn signal_frames_carry_credential_token_and_a_bounded_signal() {
    let frame = json!({
        "type": "lyre.stream.signal",
        "credential": "device-credential",
        "token": "lease-token",
        "signal": {
            "kind": "candidate",
            "candidate": "candidate:1 1 udp 2122260223 192.0.2.1 5000 typ host",
            "sdpMid": "0",
            "sdpMLineIndex": 0,
        },
    });
    let admission = &schemas::STREAM_RELAY_ADMISSION_SCHEMA;
    assert_eq!(parsed(admission, &frame), frame);
    let schema = &schemas::STREAM_RELAY_SIGNAL_REQUEST_SCHEMA;
    rejects(schema, &with(&frame, json!({ "extra": true })));
    let empty = json!({ "kind": "candidate", "candidate": "" });
    rejects(schema, &with(&frame, json!({ "signal": empty })));
}

#[test]
fn outbound_relay_signals_carry_no_credentials() {
    let signal = json!({ "kind": "offer", "sdp": "v=0" });
    let schema = &schemas::STREAM_RELAY_SIGNAL_MESSAGE_SCHEMA;
    let message = json!({ "type": "lyre.stream.signal", "signal": signal });
    assert_eq!(parsed(schema, &message), message);
    let credentials = json!({ "credential": "x", "token": "y" });
    rejects(schema, &with(&message, credentials));
}
