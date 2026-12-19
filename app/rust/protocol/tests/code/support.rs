//! Shared helpers. A rule without a Rust port never counts as a rejection.

use amble_protocol::generated::messages::WS_OUTBOUND_MESSAGE_SCHEMA;
use amble_protocol::{Failure, Schema, Wire};
use serde_json::{Map, Value};

/// zod's `safeParse`.
pub fn check<T: Wire>(schema: &Schema<T>, input: &Value) -> Result<Value, String> {
    schema.validate(input).map_err(|failure| match failure {
        Failure::Invalid(why) => why,
        Failure::Unported(id) => panic!("unported hook {id}"),
    })
}

/// `safeParse(input).success`.
pub fn accepts<T: Wire>(schema: &Schema<T>, input: &Value) -> bool {
    check(schema, input).is_ok()
}

/// `parse(input)`: the normalised value, or a panic. Also reads it into the Rust type.
#[track_caller]
pub fn parsed<T: Wire>(schema: &Schema<T>, input: &Value) -> Value {
    let value = check(schema, input).unwrap_or_else(|why| panic!("rejected: {why}\n{input}"));
    schema.parse(input).expect("reads into the Rust type");
    value
}

#[track_caller]
pub fn assert_accepts<T: Wire>(schema: &Schema<T>, input: &Value) {
    parsed(schema, input);
}

#[track_caller]
pub fn assert_rejects<T: Wire>(schema: &Schema<T>, input: &Value) {
    assert!(!accepts(schema, input), "accepted: {input}");
}

/// `parse(input)` equals the input.
#[track_caller]
pub fn assert_unchanged<T: Wire>(schema: &Schema<T>, input: &Value) {
    assert_eq!(&parsed(schema, input), input);
}

/// `validateWSOutboundMessage(input).success`, through the canonical message schema.
#[track_caller]
pub fn assert_outbound(input: &Value, expected: bool) {
    let outcome = check(&WS_OUTBOUND_MESSAGE_SCHEMA, input);
    assert_eq!(outcome.is_ok(), expected, "{outcome:?}\n{input}");
}

/// A session envelope around one daemon message.
pub fn session(message: Value) -> Value {
    serde_json::json!({ "type": "session", "message": message })
}

/// Stands for an `undefined` property in [`with`].
pub const UNDEFINED: &str = "\u{0}undefined";

/// `{ ...base, ...patch }`.
pub fn with(base: &Value, patch: Value) -> Value {
    let mut out: Map<String, Value> = base.as_object().expect("an object").clone();
    for (key, value) in patch.as_object().expect("an object patch") {
        if value == UNDEFINED {
            out.shift_remove(key);
        } else {
            out.insert(key.clone(), value.clone());
        }
    }
    Value::Object(out)
}
