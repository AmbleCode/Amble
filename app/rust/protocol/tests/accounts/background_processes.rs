use amble_protocol::generated::background_processes::*;
use serde_json::json;

use crate::{accepts, rejects, with};

#[test]
fn bounded_opaque_stop_requires_exact_observation_revision() {
    let request = json!({
        "type": "agent.background_process.stop.request",
        "agentId": "agent",
        "requestId": "r",
        "id": "opaque",
        "revision": "observation",
    });
    let schema = &BACKGROUND_PROCESS_STOP_REQUEST_SCHEMA;
    accepts(schema, request.clone());
    rejects(schema, with(&request, json!({ "revision": "" })));
    rejects(schema, with(&request, json!({ "id": "x".repeat(201) })));
    rejects(
        &BACKGROUND_PROCESSES_SNAPSHOT_SCHEMA,
        json!({ "state": "unknown", "revision": "r", "items": [] }),
    );
}
