//! Counterpart of `direct-input.test.ts`.

use amble_protocol::generated::{remote_desktop, stream_engine, whole_desktop};
use amble_protocol::logic::devices::screen::{
    encode_input_protected_notice, parse_input_protected_notice,
};
use serde_json::{json, Value};

use support::*;

/// Assertion helpers shared by the screen test files.
pub(crate) mod support {
    use amble_protocol::{Failure, Schema, Wire};
    use serde_json::Value;

    /// `parse`: the normalised value.
    #[track_caller]
    pub fn parsed<T: Wire>(schema: &Schema<T>, input: &Value) -> Value {
        match schema.validate(input) {
            Ok(value) => value,
            Err(failure) => panic!("expected to parse {input}: {failure}"),
        }
    }

    /// `safeParse(..).success` is true.
    #[track_caller]
    pub fn accepts<T: Wire>(schema: &Schema<T>, input: &Value) {
        parsed(schema, input);
    }

    /// `safeParse(..).success` is false. An unported hook does not count as a refusal.
    #[track_caller]
    pub fn rejects<T: Wire>(schema: &Schema<T>, input: &Value) {
        let result = schema.validate(input);
        assert!(
            matches!(result, Err(Failure::Invalid(_))),
            "expected a refusal of {input}, got {result:?}"
        );
    }

    /// `{ ...base, ...patch }`.
    pub fn with(base: &Value, patch: Value) -> Value {
        let mut out = base.as_object().expect("object").clone();
        out.extend(patch.as_object().expect("object").clone());
        Value::Object(out)
    }

    /// `{ ...base, [key]: undefined }`.
    pub fn without(base: &Value, key: &str) -> Value {
        let mut out = base.as_object().expect("object").clone();
        out.shift_remove(key);
        Value::Object(out)
    }
}

fn lease() -> Value {
    json!({
        "type": "stream.engine.input.lease",
        "sessionId": "engine-1",
        "issuedAtMs": 1_000,
        "ttlMs": 1_000,
    })
}

#[test]
fn a_confirmation_is_bounded_to_one_second_and_carries_when_it_was_checked() {
    let schema = &stream_engine::STREAM_ENGINE_DAEMON_MESSAGE_SCHEMA;
    let lease = lease();
    assert_eq!(parsed(schema, &lease), lease);
    assert_eq!(
        parsed(schema, &with(&lease, json!({ "ttlMs": 0 })))["ttlMs"],
        0
    );
    for bad in [
        with(&lease, json!({ "ttlMs": 1_001 })),
        with(&lease, json!({ "ttlMs": -1 })),
        without(&lease, "issuedAtMs"),
    ] {
        rejects(schema, &bad);
    }
}

#[test]
fn every_new_field_is_optional_so_earlier_peers_still_parse() {
    let open_schema = &whole_desktop::STREAM_DESKTOP_OPEN_REQUEST_SCHEMA;
    let request = json!({
        "type": "stream.desktop.open.request",
        "requestId": "r",
        "grant": "desktop-control",
    });
    assert_eq!(parsed(open_schema, &request), request);
    let direct = with(&request, json!({ "directInput": true }));
    assert_eq!(parsed(open_schema, &direct)["directInput"], true);
    let session = json!({ "sessionId": "s", "protocol": "native", "grant": "desktop-control" });
    assert_eq!(
        parsed(&whole_desktop::STREAM_DESKTOP_SESSION_SCHEMA, &session),
        session
    );
    let capabilities = json!({ "encoders": ["software"] });
    assert_eq!(
        parsed(
            &remote_desktop::STREAM_HOST_CAPABILITIES_SCHEMA,
            &capabilities
        ),
        capabilities
    );
    let open = json!({
        "type": "stream.engine.open.request",
        "requestId": "r",
        "sessionId": "s",
        "sourceId": "display",
        "grant": "control",
    });
    assert_eq!(
        parsed(&stream_engine::STREAM_ENGINE_OPEN_REQUEST_SCHEMA, &open),
        open
    );
}

#[test]
fn protected_window_notice_round_trips_both_states() {
    for state in [true, false] {
        let notice = Value::String(encode_input_protected_notice(state));
        assert_eq!(parse_input_protected_notice(&notice), Some(state));
    }
}

#[test]
fn protected_window_notice_ignores_anything_else_a_channel_could_carry() {
    for bad in [
        json!("not json"),
        json!("null"),
        json!(r#"{"type":"input-protected"}"#),
        json!(r#"{"type":"input-protected","protected":"yes"}"#),
        json!(r#"{"type":"other","protected":true}"#),
        json!("x".repeat(10_000)),
        json!(5),
    ] {
        assert_eq!(parse_input_protected_notice(&bad), None, "{bad}");
    }
}
