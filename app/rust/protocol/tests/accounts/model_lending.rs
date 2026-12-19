use amble_protocol::generated::messages::{
    SESSION_OUTBOUND_MESSAGE_SCHEMA, WS_OUTBOUND_MESSAGE_SCHEMA,
};
use amble_protocol::generated::model_lending::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with, without};

fn legacy_reply() -> Value {
    json!({
        "type": "remote.models.lending.get.response",
        "payload": {
            "requestId": "request",
            "grant": [{ "provider": "old-subscription" }],
            "limits": {},
            "developers": [{ "principalId": "developer", "label": "Developer" }],
            "migratedGrant": true,
        },
    })
}

fn eligibility() -> Value {
    json!({
        "provider": "direct-key-work",
        "allowed": true,
        "reason": "Uses the OpenAI API with a key kept on this computer.",
    })
}

fn reply_with(extra: Value) -> Value {
    let reply = legacy_reply();
    let payload = with(&reply["payload"], extra);
    with(&reply, json!({ "payload": payload }))
}

#[test]
fn accepts_old_hosts_without_approving_their_saved_grants() {
    let parsed = accepts(&MODEL_LENDING_GET_RESPONSE_SCHEMA, legacy_reply());
    assert!(parsed["payload"].get("eligibility").is_none());
    assert_eq!(
        parsed["payload"]["grant"],
        legacy_reply()["payload"]["grant"]
    );
}

#[test]
fn carries_host_eligibility_through_the_shared_wire_schema() {
    let response = reply_with(json!({ "eligibility": [eligibility()] }));
    assert_eq!(
        accepts(&SESSION_OUTBOUND_MESSAGE_SCHEMA, response.clone()),
        response
    );
    let frame = json!({ "type": "session", "message": response });
    assert_eq!(accepts(&WS_OUTBOUND_MESSAGE_SCHEMA, frame.clone()), frame);
}

/// The reply schema of a client from before eligibility: it keeps only the fields it declares.
fn old_client_reads(reply: &Value) -> Value {
    let declared = [
        "requestId",
        "grant",
        "limits",
        "developers",
        "migratedGrant",
    ];
    let payload: serde_json::Map<String, Value> = declared
        .iter()
        .filter_map(|key| Some(((*key).to_owned(), reply["payload"].get(*key)?.clone())))
        .collect();
    json!({ "type": reply["type"], "payload": payload })
}

#[test]
fn older_clients_strip_optional_eligibility_and_retain_their_original_reply() {
    let newer = reply_with(json!({ "eligibility": [eligibility()] }));
    let old = old_client_reads(&newer);
    assert_eq!(old["type"], "remote.models.lending.get.response");
    assert_eq!(old, legacy_reply());
}

#[test]
fn carries_the_saved_key_name_through_lending_activity_without_client_setup() {
    let reply = accepts(
        &MODEL_LENDING_GET_RESPONSE_SCHEMA,
        reply_with(json!({
            "eligibility": [eligibility()],
            "eligibilityLabels": { "direct-key-work": "Work key" },
        })),
    );
    assert_eq!(
        reply["payload"]["eligibilityLabels"]["direct-key-work"],
        "Work key"
    );
    let activity = accepts(
        &MODEL_LENDING_ACTIVITY_RESPONSE_SCHEMA,
        json!({
            "type": "remote.models.lending.activity.response",
            "payload": {
                "requestId": "request",
                "active": [{
                    "requestId": "source-request",
                    "principalId": "owner",
                    "principalLabel": "MacBook",
                    "provider": "direct-key-work",
                    "providerLabel": "Work key",
                    "model": "opencode-go/deepseek-v4.1-flash",
                    "startedAt": "2026-10-26T16:00:00.000Z",
                }],
                "history": [],
            },
        }),
    );
    assert_eq!(
        activity["payload"]["active"][0]["providerLabel"],
        "Work key"
    );
}

#[test]
fn bounds_metadata_and_rejects_credentials_or_incomplete_eligibility() {
    let eligibility = eligibility();
    for entry in [
        with(&eligibility, json!({ "apiKey": "secret" })),
        with(
            &eligibility,
            json!({ "label": "unknown to the strict entry schema" }),
        ),
        without(&eligibility, "allowed"),
        with(&eligibility, json!({ "reason": "x".repeat(501) })),
        with(&eligibility, json!({ "provider": "" })),
    ] {
        rejects(&MODEL_LENDING_ELIGIBILITY_SCHEMA, entry);
    }
    rejects(
        &MODEL_LENDING_GET_RESPONSE_SCHEMA,
        reply_with(json!({ "eligibility": vec![eligibility; 257] })),
    );
}

#[test]
fn clients_cannot_supply_eligibility_approval_with_a_grant() {
    rejects(
        &MODEL_LENDING_SET_REQUEST_SCHEMA,
        json!({
            "type": "remote.models.lending.set.request",
            "requestId": "request",
            "grant": [{ "provider": "subscription" }],
            "limits": {},
            "eligibility": [with(&eligibility(), json!({ "provider": "subscription" }))],
        }),
    );
}
