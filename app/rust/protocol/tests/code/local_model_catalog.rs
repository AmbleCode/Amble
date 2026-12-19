//! `src/local-model-catalog.test.ts`.

use amble_protocol::generated::local_model_catalog::{
    LOCAL_MODEL_CAPABILITIES_SCHEMA as CAPABILITIES, LOCAL_MODEL_CATALOG_REQUEST_SCHEMA as REQUEST,
    LOCAL_MODEL_CATALOG_RESPONSE_SCHEMA as RESPONSE, LOCAL_MODEL_CONNECTION_SCHEMA as CONNECTION,
    LOCAL_MODEL_ENTRY_SCHEMA as ENTRY,
};
use serde_json::{json, Value};

use crate::support::*;

fn entry() -> Value {
    json!({
        "key": "ollama:llama3.2", "modelId": "llama3.2", "displayName": "Llama 3.2",
        "provider": "ollama", "baseUrl": "http://127.0.0.1:11434", "location": "computer",
        "capabilities": {}, "status": "available",
    })
}

fn request(id: &str, operation: &str) -> Value {
    json!({ "type": "localmodel.catalog.request", "requestId": id, "operation": operation })
}

/// TS: accepts optional discovery request fields
#[test]
fn accepts_optional_discovery_fields() {
    assert_eq!(
        parsed(&REQUEST, &request("req-1", "discover"))["operation"],
        "discover"
    );
    let connect = with(
        &request("req-2", "connect"),
        json!({
            "connection": { "address": "http://localhost:1234/v1" },
            "modelId": "model-a", "providerId": "local-profile",
        }),
    );
    let value = parsed(&REQUEST, &connect);
    assert_eq!(value["modelId"], "model-a");
    assert_eq!(value["providerId"], "local-profile");
}

/// TS: enforces connection, context, timeout, and model bounds
#[test]
fn enforces_bounds() {
    let localhost = json!({ "address": "http://localhost" });
    assert_rejects(&CONNECTION, &json!({ "address": "" }));
    assert_rejects(&CONNECTION, &json!({ "address": "a".repeat(2049) }));
    for patch in [
        json!({ "timeoutMs": 999 }),
        json!({ "timeoutMs": 120001 }),
        json!({ "contextLength": 1023 }),
        json!({ "contextLength": 2097153 }),
    ] {
        assert_rejects(&CONNECTION, &with(&localhost, patch));
    }
    for model in [String::new(), "m".repeat(1001)] {
        assert_rejects(
            &REQUEST,
            &with(&request("r", "test"), json!({ "modelId": model })),
        );
    }
}

/// TS: keeps optional capability booleans and strips secrets from model entries
#[test]
fn keeps_capabilities_and_strips_secrets() {
    assert_unchanged(&CAPABILITIES, &json!({ "text": false, "tools": true }));
    assert_unchanged(&CAPABILITIES, &json!({}));
    let value = parsed(&ENTRY, &with(&entry(), json!({ "apiKey": "secret" })));
    assert!(value.get("apiKey").is_none());
}

/// TS: accepts a bounded response with optional diagnostics
#[test]
fn accepts_a_response_with_diagnostics() {
    let value = parsed(
        &RESPONSE,
        &json!({
            "type": "localmodel.catalog.response",
            "payload": {
                "requestId": "req-3", "models": [entry()], "servers": [],
                "diagnostic": { "code": "LOCAL_MODEL_OFFLINE", "message": "offline" },
            },
        }),
    );
    assert_eq!(value["payload"]["models"].as_array().unwrap().len(), 1);
}
