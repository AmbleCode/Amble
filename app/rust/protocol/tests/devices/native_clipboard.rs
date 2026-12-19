//! Counterpart of `native-clipboard.test.ts`.
//!
//! `validateWSOutboundMessage` sends clipboard messages to the canonical
//! `WSOutboundMessageSchema`, which is what these cases validate. A lone surrogate cannot be
//! held by a Rust string, so those rows assert that such a frame is refused when it is decoded.

use amble_protocol::generated::{messages, stream_engine, whole_desktop};
use amble_protocol::logic::devices::screen::{
    is_valid_native_clipboard_text, is_valid_native_clipboard_value,
};
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn assert_undecodable(escaped: &str) {
    assert!(serde_json::from_str::<Value>(&format!("\"{escaped}\"")).is_err());
}

#[test]
fn canonical_outbound_clipboard_validation_retains_unicode_and_byte_refinements() {
    let envelope = |text: &str| {
        json!({
            "type": "session",
            "message": {
                "type": "stream.desktop.clipboard.read.response",
                "payload": { "requestId": "read", "result": { "status": "read", "text": text } },
            },
        })
    };
    let schema = &messages::WS_OUTBOUND_MESSAGE_SCHEMA;
    accepts(schema, &envelope("plain\r\n\t😀"));
    rejects(schema, &envelope("\0"));
    assert_undecodable("\\uD800");
    rejects(schema, &envelope(&"😀".repeat(16_385)));
    // The daemon sends engine requests too, so this frame is refused for its text alone. With
    // the lone surrogate of the TypeScript case it does not even decode (asserted above); NUL
    // reaches the same refinement.
    rejects(
        schema,
        &json!({
            "type": "session",
            "message": {
                "type": "stream.engine.clipboard.request",
                "requestId": "write",
                "sessionId": "session",
                "operation": "write",
                "authorized": true,
                "text": "\0",
            },
        }),
    );
}

#[test]
fn clipboard_validates_utf_8_and_unicode_without_changing_ordinary_text() {
    for text in [
        String::new(),
        "\tA\r\nB\n".to_owned(),
        "\u{4e2d}\u{1f600}e\u{301}".to_owned(),
        "a".repeat(65536),
        "\u{1f600}".repeat(16384),
    ] {
        assert!(is_valid_native_clipboard_text(&text));
        let value = json!(text);
        let schema = &whole_desktop::NATIVE_CLIPBOARD_TEXT_SCHEMA;
        assert_eq!(parsed(schema, &value), value);
    }
    for value in [
        json!("\0"),
        json!("a".repeat(65537)),
        json!("\u{1f600}".repeat(16385)),
        json!(5),
    ] {
        assert!(!is_valid_native_clipboard_value(&value));
    }
    assert_undecodable("\\ud800");
    assert_undecodable("\\udfff");
}

#[test]
fn public_clipboard_operations_require_an_explicit_authorization_literal() {
    let read = json!({
        "type": "stream.desktop.clipboard.read.request",
        "requestId": "r",
        "sessionId": "s",
    });
    rejects(
        &whole_desktop::STREAM_DESKTOP_CLIPBOARD_READ_REQUEST_SCHEMA,
        &read,
    );
    // The write request carrying a lone surrogate never decodes.
    assert_undecodable("\\ud800");
    accepts(
        &messages::SESSION_INBOUND_MESSAGE_SCHEMA,
        &with(&read, json!({ "authorized": true })),
    );
    rejects(
        &messages::SESSION_OUTBOUND_MESSAGE_SCHEMA,
        &json!({
            "type": "stream.desktop.clipboard.read.response",
            "payload": { "requestId": "r", "result": { "status": "read", "text": "\0" } },
        }),
    );
}

#[test]
fn private_engine_read_and_write_have_exact_directional_payloads() {
    let base = json!({
        "type": "stream.engine.clipboard.request",
        "requestId": "r",
        "sessionId": "s",
        "authorized": true,
    });
    let schema = &stream_engine::STREAM_ENGINE_CLIPBOARD_REQUEST_SCHEMA;
    rejects(schema, &with(&base, json!({ "operation": "write" })));
    let read = json!({ "operation": "read", "text": "x" });
    rejects(schema, &with(&base, read));
    let write = json!({ "operation": "write", "text": "" });
    accepts(schema, &with(&base, write));
}

#[test]
fn old_session_and_availability_shapes_retain_disabled_capability_absence() {
    let session = parsed(
        &whole_desktop::STREAM_DESKTOP_SESSION_SCHEMA,
        &json!({
            "sessionId": "s",
            "protocol": "native",
            "grant": "desktop-view",
            "clipboard": false,
        }),
    );
    assert_eq!(session.get("nativeClipboard"), None);
    let availability = parsed(
        &whole_desktop::STREAM_DESKTOP_AVAILABILITY_SCHEMA,
        &json!({ "available": false, "protocol": null, "reason": "not-configured" }),
    );
    assert_eq!(availability.get("nativeClipboard"), None);
}
