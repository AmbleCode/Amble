use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA, SESSION_INBOUND_MESSAGE_SCHEMA,
    SESSION_OUTBOUND_MESSAGE_SCHEMA,
};
use serde_json::{json, Value};

use crate::{accepts, assert_matches, with};

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn shared_configuration_capability_is_optional_and_ordinary_old_client_profile_edits_remain_accepted(
) {
    let previous = json!({ "status": "server_info", "serverId": "host", "features": {} });
    let parsed = accepts(&SERVER_INFO_STATUS_PAYLOAD_SCHEMA, previous.clone());
    assert!(parsed["features"].get("sharedAgentProfilesCas").is_none());
    let parsed = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        with(
            &previous,
            json!({ "features": { "sharedAgentProfilesCas": true } }),
        ),
    );
    assert_eq!(
        parsed["features"]["sharedAgentProfilesCas"],
        Value::Bool(true)
    );
    let old_edit = json!({
        "type": "set_daemon_config_request",
        "requestId": "old-client",
        "config": { "agentProfiles": [{ "id": "a", "name": "Profile", "provider": "codex" }] },
    });
    assert_eq!(
        accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, old_edit.clone()),
        old_edit
    );
}

#[test]
fn existing_config_envelopes_preserve_cas_marker_and_owner_revision_for_host_validation() {
    let revision = "a".repeat(64);
    let request = json!({
        "type": "set_daemon_config_request",
        "requestId": "review",
        "config": {
            "sharedAgentProfilesImport": { "version": 1, "expectedRevision": revision, "profiles": [] },
        },
    });
    assert_eq!(
        accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, request.clone()),
        request
    );
    let response = json!({
        "type": "set_daemon_config_response",
        "payload": {
            "requestId": "review",
            "config": {
                "mcp": { "injectIntoAgents": false },
                "agentProfiles": [],
                "sharedAgentProfiles": { "version": 1, "revision": revision },
            },
        },
    });
    let parsed = accepts(&SESSION_OUTBOUND_MESSAGE_SCHEMA, response.clone());
    assert_matches(&parsed, &response);
}
