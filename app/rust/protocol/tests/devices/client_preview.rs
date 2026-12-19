//! Counterpart of `client_preview` tests. Also holds the assertion helpers the other
//! connection, preview and remote test modules share.

use amble_protocol::generated::client_preview::{
    PREVIEW_DIAGNOSTICS_REQUEST_SCHEMA as REQUEST, PREVIEW_DIAGNOSTIC_ENTRY_SCHEMA as ENTRY,
};
use amble_protocol::{Failure, Schema, Wire};
use serde_json::{json, Value};

/// `schema.parse(input)`.
#[track_caller]
pub(crate) fn parsed<T: Wire>(schema: &Schema<T>, input: &Value) -> Value {
    match schema.validate(input) {
        Ok(value) => value,
        Err(failure) => panic!("expected to accept {input}: {failure}"),
    }
}

/// `safeParse(input).success === false`. An unported rule does not count as a refusal.
#[track_caller]
pub(crate) fn rejects<T: Wire>(schema: &Schema<T>, input: &Value) {
    match schema.validate(input) {
        Err(Failure::Invalid(_)) => {}
        other => panic!("expected to refuse {input}: {other:?}"),
    }
}

/// `{ ...base, ...patch }`.
pub(crate) fn with(base: &Value, patch: Value) -> Value {
    let mut out = base.as_object().expect("object").clone();
    out.extend(patch.as_object().expect("object").clone());
    Value::Object(out)
}

#[test]
fn accepts_native_media_denial_without_requested_origins_or_resource_details() {
    let entry = json!({
        "occurredAt": 1,
        "source": "amble-mobile",
        "level": "warning",
        "code": "RUNTIME_CAPABILITY_DENIED",
    });
    assert_eq!(parsed(&ENTRY, &entry), entry);
    rejects(
        &ENTRY,
        &with(&entry, json!({ "origin": "https://private.test" })),
    );
}

#[test]
fn accepts_bounded_structured_client_evidence() {
    let request = parsed(
        &REQUEST,
        &json!({
            "type": "lyre.preview.diagnostics",
            "credential": "paired-device-credential",
            "remote": { "workspaceId": "workspace", "scriptName": "web" },
            "entries": [{
                "occurredAt": 1_789_000_000_000_u64,
                "source": "generated-app",
                "level": "error",
                "code": "GENERATED_APP_CONSOLE_ERROR",
                "line": 42,
                "messageLength": 31,
                "fingerprint": "a".repeat(64),
            }],
        }),
    );
    assert_eq!(request["entries"][0]["code"], "GENERATED_APP_CONSOLE_ERROR");
    assert_eq!(request["entries"][0]["line"], 42);
}

#[test]
fn cannot_carry_console_text_source_urls_or_arbitrary_codes() {
    let base = json!({
        "occurredAt": 1,
        "source": "generated-app",
        "level": "error",
        "code": "GENERATED_APP_CONSOLE_ERROR",
    });
    for patch in [
        json!({ "message": "token=secret" }),
        json!({ "url": "https://example.test/?token=secret" }),
        json!({ "sourceText": "process.env.SECRET" }),
        json!({ "code": "WHATEVER_THE_PAGE_SUPPLIED" }),
    ] {
        rejects(&ENTRY, &with(&base, patch));
    }
}

#[test]
fn rejects_unbounded_batches_and_malformed_fingerprints() {
    let entry = json!({
        "occurredAt": 1,
        "source": "amble-mobile",
        "level": "info",
        "code": "PREVIEW_MOBILE_OPEN_FAILED",
    });
    rejects(
        &REQUEST,
        &json!({
            "type": "lyre.preview.diagnostics",
            "credential": "credential",
            "entries": vec![entry.clone(); 17],
        }),
    );
    rejects(
        &ENTRY,
        &with(&entry, json!({ "fingerprint": "not-a-hash" })),
    );
}
