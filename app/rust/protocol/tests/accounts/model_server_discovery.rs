use amble_protocol::generated::model_server_discovery::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

fn candidate() -> Value {
    json!({
        "id": "http://192.168.1.20:11434",
        "address": "http://192.168.1.20:11434",
        "baseUrl": "http://192.168.1.20:11434/v1",
        "host": "192.168.1.20",
        "port": 11434,
        "provider": "ollama",
        "location": "network",
        "source": "lan",
        "status": "reachable",
        "modelCount": 2,
        "modelIds": ["qwen2.5-coder:7b", "llama3.2"],
    })
}

fn response(candidates: Vec<Value>, truncated: bool, scanned: u32) -> Value {
    json!({
        "type": "modelserver.discovery.response",
        "payload": {
            "requestId": "r",
            "candidates": candidates,
            "diagnostics": [],
            "truncated": truncated,
            "deadlineReached": false,
            "scannedHosts": scanned,
        },
    })
}

#[test]
fn accepts_a_discovery_request_with_and_without_options() {
    let plain = accepts(
        &MODEL_SERVER_DISCOVERY_REQUEST_SCHEMA,
        json!({ "type": "modelserver.discovery.request", "requestId": "r1" }),
    );
    assert_eq!(plain["requestId"], "r1");
    let with_options = accepts(
        &MODEL_SERVER_DISCOVERY_REQUEST_SCHEMA,
        json!({
            "type": "modelserver.discovery.request",
            "requestId": "r2",
            "options": { "mdns": true, "localHostnames": ["workstation.local"], "ports": [11434] },
        }),
    );
    assert_eq!(with_options["options"]["mdns"], true);
}

#[test]
fn enforces_bounded_options() {
    for options in [
        json!({ "maxHosts": 0 }),
        json!({ "concurrency": 65 }),
        json!({ "probeTimeoutMs": 100 }),
        json!({ "deadlineMs": 500 }),
        json!({ "ports": [70000] }),
        json!({ "localHostnames": vec!["a.local"; 21] }),
    ] {
        rejects(&MODEL_SERVER_DISCOVERY_OPTIONS_SCHEMA, options);
    }
}

#[test]
fn accepts_a_bounded_candidate_and_response() {
    let parsed = accepts(
        &MODEL_SERVER_DISCOVERY_RESPONSE_SCHEMA,
        response(vec![candidate()], false, 12),
    );
    let ids = &parsed["payload"]["candidates"][0]["modelIds"];
    assert_eq!(ids.as_array().map(Vec::len), Some(2));
    rejects(
        &MODEL_SERVER_DISCOVERY_CANDIDATE_SCHEMA,
        with(&candidate(), json!({ "port": 0 })),
    );
}

#[test]
fn caps_candidates_and_strips_unexpected_fields() {
    let parsed = accepts(
        &MODEL_SERVER_DISCOVERY_CANDIDATE_SCHEMA,
        with(&candidate(), json!({ "apiKey": "secret" })),
    );
    assert!(parsed.get("apiKey").is_none());
    rejects(
        &MODEL_SERVER_DISCOVERY_RESPONSE_SCHEMA,
        response(vec![candidate(); 201], true, 0),
    );
}
