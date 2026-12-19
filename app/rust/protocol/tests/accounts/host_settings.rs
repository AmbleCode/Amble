use amble_protocol::generated::host_settings::*;
use amble_protocol::generated::remote_access::OWNER_APPROVAL_SCHEMA;
use serde_json::json;

use crate::{accepts, assert_same_schema, rejects};

#[test]
fn light_permission_entry_retains_identity_and_owner_approval_denial() {
    assert_same_schema("daemon_permissions", "messages", "DAEMON_PERMISSION_SCHEMA");
    rejects(
        &OWNER_APPROVAL_SCHEMA,
        json!({ "permissions": ["unknown.permission"] }),
    );
    rejects(&OWNER_APPROVAL_SCHEMA, json!({ "permissions": [] }));
    assert_eq!(
        accepts(
            &OWNER_APPROVAL_SCHEMA,
            json!({ "permissions": ["daemon.manage"] })
        ),
        json!({ "permissions": ["daemon.manage"] })
    );
}

#[test]
fn messages_preserves_the_existing_schema_identities_and_settings_defaults() {
    for name in [
        "REMOTE_DESKTOP_STREAM_APP_SCHEMA",
        "REMOTE_DESKTOP_ENCODER_SCHEMA",
        "REMOTE_DESKTOP_CONFIG_SCHEMA",
        "REMOTE_DESKTOP_CONFIG_PATCH_SCHEMA",
        "ORCHESTRATION_MODEL_REF_SCHEMA",
    ] {
        assert_same_schema("messages", "host_settings", name);
    }
    assert_eq!(
        accepts(&REMOTE_DESKTOP_CONFIG_SCHEMA, json!({})),
        json!({
            "enabled": false,
            "binaryPath": "",
            "hostAddress": "127.0.0.1",
            "port": 47990,
            "encoder": "auto",
            "bitrateMbps": 30,
            "streamApps": [],
            "iceServers": [],
        })
    );
}

#[test]
fn light_settings_retain_partial_updates_and_malformed_configuration_denials() {
    assert_eq!(
        accepts(
            &REMOTE_DESKTOP_CONFIG_PATCH_SCHEMA,
            json!({ "enabled": true })
        ),
        json!({ "enabled": true })
    );
    rejects(&REMOTE_DESKTOP_CONFIG_SCHEMA, json!({ "port": 0 }));
    let servers = vec![json!({ "urls": "stun:example.invalid" }); 9];
    rejects(
        &REMOTE_DESKTOP_CONFIG_SCHEMA,
        json!({ "iceServers": servers }),
    );
    rejects(
        &ORCHESTRATION_MODEL_REF_SCHEMA,
        json!({ "provider": "", "model": "m" }),
    );
    let model = json!({ "provider": "p", "model": "m", "future": true });
    assert_eq!(
        accepts(&ORCHESTRATION_MODEL_REF_SCHEMA, model.clone()),
        model
    );
}
