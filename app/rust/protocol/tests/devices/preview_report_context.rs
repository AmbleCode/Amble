//! Counterpart of `preview_report_context` tests.

use amble_protocol::generated::preview_report_context::PREVIEW_REPORT_CONTEXT_SCHEMA as CONTEXT;
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn context() -> Value {
    json!({
        "version": 1,
        "previewSession": "a".repeat(32),
        "observedAt": 1234,
        "build": { "state": "unknown" },
    })
}

/// The test's own older reader, `z.object({ active: z.literal(true) })`: it keeps `active`
/// and drops every other key.
fn older_status_reader(input: &Value) -> Option<Value> {
    (input["active"] == true).then(|| json!({ "active": true }))
}

#[test]
fn passive_preview_context_carries_no_process_or_build_revision_claim() {
    assert_eq!(parsed(&CONTEXT, &context()), context());
    let status = json!({ "active": true, "reportContext": context() });
    assert_eq!(
        older_status_reader(&status),
        Some(json!({ "active": true }))
    );
}

#[test]
fn refuses_malformed_or_authority_bearing_context() {
    for patch in [
        json!({ "version": 2 }),
        json!({ "previewSession": "secret-token-or-url" }),
        json!({ "observedAt": -1 }),
        json!({ "observedAt": 8_640_000_000_000_001_u64 }),
        json!({ "token": "private" }),
        json!({ "runtimeId": "terminal" }),
        json!({ "build": { "state": "known", "revision": "invented" } }),
        json!({ "build": { "state": "unknown", "revision": "invented" } }),
    ] {
        rejects(&CONTEXT, &with(&context(), patch));
    }
}
