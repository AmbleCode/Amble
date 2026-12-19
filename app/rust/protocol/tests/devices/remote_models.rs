//! Counterpart of `remote_models` tests.

use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND, SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::remote_models::{
    REMOTE_MODELS_COMPLETED_SCHEMA as COMPLETED, REMOTE_MODELS_REPLY_SCHEMA as REPLY,
    REMOTE_MODEL_INPUT_SCHEMA as INPUT, REMOTE_MODEL_OUTPUT_SCHEMA as OUTPUT,
    REMOTE_MODEL_REF_SCHEMA as REF, REMOTE_MODEL_RESULT_SCHEMA as RESULT,
    REMOTE_MODEL_SELECTIONS_SCHEMA as SELECTIONS,
};
use amble_protocol::logic::devices::js::json_units;
use serde_json::{json, Map, Value};

use crate::client_preview::{parsed, rejects, with};

/// The test's own copy of the previous release's envelopes: non-strict outer objects around
/// the strict result.
fn old_completed(input: &Value) -> Value {
    assert_eq!(input["type"], "remote.models.completed");
    let payload = &input["payload"];
    assert!(payload["subscriptionId"].is_string());
    json!({
        "type": "remote.models.completed",
        "payload": {
            "subscriptionId": payload["subscriptionId"],
            "result": parsed(&RESULT, &payload["result"]),
        },
    })
}

fn old_reply(input: &Value) -> Value {
    assert_eq!(input["type"], "remote.models.reply");
    assert!(input["subscriptionId"].is_string() && input["requestId"].is_string());
    json!({
        "type": "remote.models.reply",
        "subscriptionId": input["subscriptionId"],
        "requestId": input["requestId"],
        "result": parsed(&RESULT, &input["result"]),
    })
}

#[test]
fn carries_bounded_provider_diagnostics_alongside_the_unchanged_legacy_result() {
    let failure =
        json!({ "message": "You've hit your limit · resets 4am", "diagnostic": "rate_limit" });
    let result = json!({ "error": "REMOTE_MODEL_FAILED" });
    let completed = json!({
        "type": "remote.models.completed",
        "payload": { "subscriptionId": "s", "result": result, "failure": failure },
    });
    let reply = json!({
        "type": "remote.models.reply",
        "subscriptionId": "s",
        "requestId": "r",
        "result": result,
        "failure": failure,
    });
    assert_eq!(parsed(&OUTBOUND, &completed), completed);
    assert_eq!(parsed(&INBOUND, &reply), reply);
    let older_completed = old_completed(&completed);
    assert_eq!(
        older_completed["payload"],
        json!({ "subscriptionId": "s", "result": result })
    );
    let older_reply = old_reply(&reply);
    assert!(older_reply.get("failure").is_none());
    assert_eq!(parsed(&COMPLETED, &older_completed), older_completed);
    assert_eq!(parsed(&REPLY, &older_reply), older_reply);
    let payload = with(
        &completed["payload"],
        json!({ "failure": { "message": "x".repeat(4097) } }),
    );
    rejects(&COMPLETED, &with(&completed, json!({ "payload": payload })));
    for failure in [
        json!({ "message": "error", "diagnostic": "x".repeat(8193) }),
        json!({ "message": "error", "apiKey": "secret" }),
    ] {
        rejects(&REPLY, &with(&reply, json!({ "failure": failure })));
    }
}

#[test]
fn rejects_credentials_and_other_unrecognized_inference_fields() {
    rejects(
        &REF,
        &json!({ "sourceServerId": "a", "provider": "p", "model": "m", "apiKey": "secret" }),
    );
    rejects(
        &INPUT,
        &json!({ "messages": [{ "role": "user", "content": "hi" }], "apiKey": "secret" }),
    );
    rejects(&OUTPUT, &json!({ "text": "ok", "credential": "secret" }));
}

#[test]
fn bounds_selection_individual_strings_and_aggregate_payload() {
    let selection = json!({ "sourceServerId": "a", "provider": "p", "model": "m" });
    rejects(&SELECTIONS, &json!(vec![selection; 33]));
    rejects(&OUTPUT, &json!({ "text": "x".repeat(131073) }));
    let message = json!({ "role": "user", "content": "x".repeat(131072) });
    rejects(&INPUT, &json!({ "messages": vec![message; 5] }));
}

#[test]
fn bounds_source_labels_sent_with_a_selection() {
    parsed(
        &INBOUND,
        &json!({
            "type": "remote.models.set.request",
            "requestId": "r",
            "selections": [{ "sourceServerId": "s", "provider": "p", "model": "m" }],
            "sourceLabels": { "s": "Studio Mac" },
        }),
    );
    let labels: Map<String, Value> = (0..65)
        .map(|index| (format!("source-{index}"), json!("host")))
        .collect();
    rejects(
        &INBOUND,
        &json!({
            "type": "remote.models.set.request",
            "requestId": "r",
            "selections": [],
            "sourceLabels": labels,
        }),
    );
}

#[test]
fn messages_participate_in_the_shared_union_without_introducing_a_provider_enum() {
    let register = parsed(
        &INBOUND,
        &json!({
            "type": "remote.models.register.request",
            "requestId": "r",
            "sourceServerId": "s",
            "models": [{ "provider": "custom-deepseek", "model": "local/qwen" }],
        }),
    );
    assert_eq!(register["type"], "remote.models.register.request");
    let completed = parsed(
        &OUTBOUND,
        &json!({
            "type": "remote.models.completed",
            "payload": { "subscriptionId": "s", "result": { "value": { "text": "done" } } },
        }),
    );
    assert_eq!(completed["type"], "remote.models.completed");
}

/// An input whose `JSON.stringify` length is exactly `units`.
fn input_of(units: usize) -> Value {
    let build = |last: usize| {
        let full = json!({ "role": "user", "content": "x".repeat(131072) });
        let mut messages = vec![full; 3];
        messages.push(json!({ "role": "user", "content": "x".repeat(last) }));
        json!({ "messages": messages })
    };
    let value = build(units - json_units(&build(0)));
    assert_eq!(json_units(&value), units);
    value
}

#[test]
fn input_accepts_524288_json_units_boundary() {
    parsed(&INPUT, &input_of(524_288));
}

#[test]
fn input_rejects_524289_json_units_boundary() {
    rejects(&INPUT, &input_of(524_289));
}

/// An output whose `JSON.stringify` length is exactly `units`.
fn output_of(units: usize) -> Value {
    let build = |last: usize| {
        let call = json!({ "id": "i", "name": "n", "arguments": "x".repeat(last) });
        json!({ "text": "x".repeat(131072), "toolCalls": [call] })
    };
    let value = build(units - json_units(&build(0)));
    assert_eq!(json_units(&value), units);
    value
}

#[test]
fn output_accepts_262144_json_units_boundary() {
    parsed(&OUTPUT, &output_of(262_144));
}

#[test]
fn output_rejects_262145_json_units_boundary() {
    rejects(&OUTPUT, &output_of(262_145));
}
