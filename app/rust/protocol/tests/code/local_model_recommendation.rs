//! `src/local-model-recommendation.test.ts`.

use amble_protocol::generated::local_model_recommendation::{
    LOCAL_MODEL_RECOMMENDATION_REQUEST_SCHEMA as REQUEST,
    LOCAL_MODEL_RECOMMENDATION_RESPONSE_SCHEMA as RESPONSE,
};
use serde_json::{json, Value};

use crate::support::*;

const GIB: u64 = 1024 * 1024 * 1024;

fn payload() -> Value {
    json!({
        "requestId": "r1",
        "generatedAt": "2026-09-20T00:00:00.000Z",
        "expiresAt": "2026-09-20T00:05:00.000Z",
        "hardware": {
            "platform": "darwin", "arch": "arm64", "cpuCount": 10, "cpuModel": "Apple M3",
            "totalMemoryBytes": 32 * GIB, "freeMemoryBytes": 16 * GIB,
            "accelerator": "apple-silicon", "unifiedMemory": true,
        },
        "budget": {
            "totalMemoryBytes": 32 * GIB, "freeMemoryBytes": 16 * GIB, "budgetBytes": 8 * GIB,
            "limitedBy": "total", "totalShare": 0.25, "freeShare": 0.6,
        },
        "recommendations": [], "fallback": "remote", "catalogVersion": "granite-4.2-2026-09",
        "provisional": true,
    })
}

fn response(payload: Value) -> Value {
    json!({ "type": "localmodel.recommendation.response", "payload": payload })
}

/// TS: accepts a request with and without a refresh flag
#[test]
fn accepts_requests_with_and_without_refresh() {
    let request =
        |id: &str| json!({ "type": "localmodel.recommendation.request", "requestId": id });
    assert_eq!(parsed(&REQUEST, &request("r1"))["requestId"], "r1");
    let refreshed = with(&request("r2"), json!({ "refresh": true }));
    assert_eq!(parsed(&REQUEST, &refreshed)["refresh"], true);
}

/// TS: accepts a remote fallback with a configured provider
#[test]
fn accepts_a_remote_fallback() {
    let suggestion = json!({ "providerId": "amble-ai", "label": "Amble AI", "kind": "managed" });
    let value = parsed(
        &RESPONSE,
        &response(with(&payload(), json!({ "remoteSuggestion": suggestion }))),
    );
    assert_eq!(
        value["payload"]["remoteSuggestion"]["providerId"],
        "amble-ai"
    );
}

/// TS: accepts a fit with a matched installed model
#[test]
fn accepts_a_fit_with_an_installed_model() {
    let fit = json!({
        "model": {
            "id": "granite-4.2-3b-q4", "family": "IBM Granite 4.2", "tier": "3B",
            "quantization": "Q4", "qualityRank": 34,
            // 2.2 and 3 GiB
            "artifactBytes": 2.2 * GIB as f64, "estimatedWorkingSetBytes": 3 * GIB,
            "contextLength": 131072, "capabilities": { "text": true },
        },
        "headroomBytes": 5 * GIB, "reason": "Fits your budget.",
        "installedModelId": "granite4.2:3b-q4_K_M",
    });
    let value = parsed(
        &RESPONSE,
        &response(with(
            &payload(),
            json!({ "fallback": "local", "recommendations": [fit] }),
        )),
    );
    assert_eq!(
        value["payload"]["recommendations"][0]["installedModelId"],
        "granite4.2:3b-q4_K_M"
    );
}

/// TS: rejects an unknown fallback and strips unexpected fields
#[test]
fn rejects_unknown_fallback_and_strips_extras() {
    assert_rejects(
        &RESPONSE,
        &response(with(&payload(), json!({ "fallback": "maybe" }))),
    );
    let value = parsed(
        &RESPONSE,
        &response(with(&payload(), json!({ "apiKey": "secret" }))),
    );
    assert!(value["payload"].get("apiKey").is_none());
}
