//! `src/project-script-discovery.test.ts`.

use amble_protocol::generated::messages::READ_PROJECT_CONFIG_RESPONSE_MESSAGE_SCHEMA as RESPONSE;
use amble_protocol::generated::messages::WS_OUTBOUND_MESSAGE_SCHEMA;
use serde_json::{json, Value};

use crate::support::*;

fn previous_payload() -> Value {
    json!({
        "requestId": "read", "repoRoot": "/approved", "ok": true, "config": null,
        "revision": null,
    })
}

fn response(payload: &Value) -> Value {
    json!({ "type": "read_project_config_response", "payload": payload })
}

/// TS: new readers accept hosts without script discovery
#[test]
fn accepts_hosts_without_script_discovery() {
    assert_eq!(
        parsed(&RESPONSE, &response(&previous_payload()))["payload"],
        previous_payload()
    );
}

/// TS: older config readers ignore the optional catalog and retain raw config
#[test]
fn older_readers_ignore_the_catalog() {
    let payload = with(
        &previous_payload(),
        json!({ "scriptDiscovery": {
            "scripts": { "dev": { "command": "npm run dev" } }, "suggestedNames": ["dev"],
        } }),
    );
    // TypeScript omits `scriptDiscovery` from the payload schema to stand for an older reader.
    // That schema does not know the key, so the same reader is this schema and an unknown key.
    let unknown = with(
        &previous_payload(),
        json!({ "laterCatalog": payload["scriptDiscovery"] }),
    );
    assert_eq!(
        parsed(&RESPONSE, &response(&unknown))["payload"],
        previous_payload()
    );
    assert_eq!(parsed(&RESPONSE, &response(&payload))["payload"], payload);
    assert_unchanged(&WS_OUTBOUND_MESSAGE_SCHEMA, &session(response(&payload)));
}
