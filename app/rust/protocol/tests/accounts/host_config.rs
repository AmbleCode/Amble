use amble_protocol::generated::{host_config, host_settings};
use serde_json::{json, Value};

use crate::{accepts, assert_same_schema, rejects, with};

#[test]
fn shares_schema_object_and_type_identity_with_existing_wire_exports() {
    for name in [
        "REMOTE_DESKTOP_STREAM_APP_SCHEMA",
        "REMOTE_DESKTOP_ENCODER_SCHEMA",
        "REMOTE_DESKTOP_CONFIG_SCHEMA",
        "REMOTE_DESKTOP_CONFIG_PATCH_SCHEMA",
        "ORCHESTRATION_MODEL_REF_SCHEMA",
    ] {
        assert_same_schema("host_settings", "messages", name);
    }
}

#[test]
fn retains_desktop_defaults_passthrough_and_patches_without_defaults() {
    assert_eq!(
        accepts(
            &host_settings::REMOTE_DESKTOP_CONFIG_SCHEMA,
            json!({ "futureSetting": true })
        ),
        json!({
            "enabled": false,
            "binaryPath": "",
            "hostAddress": "127.0.0.1",
            "port": 47990,
            "encoder": "auto",
            "bitrateMbps": 30,
            "streamApps": [],
            "iceServers": [],
            "futureSetting": true,
        })
    );
    let patch = &host_settings::REMOTE_DESKTOP_CONFIG_PATCH_SCHEMA;
    assert_eq!(
        accepts(patch, json!({ "enabled": true })),
        json!({ "enabled": true })
    );
    assert_eq!(accepts(patch, json!({})), json!({}));
}

#[test]
fn retains_stream_application_fields_ice_configuration_and_unknown_model_fields() {
    let stream_app = json!({
        "id": "unity",
        "kind": "unity-project",
        "targetRef": "/project",
        "projectIds": ["p"],
        "displayLabel": "Unity",
        "future": 1,
    });
    let ice = json!([{ "urls": ["stun:example.com"] }]);
    let parsed = accepts(
        &host_settings::REMOTE_DESKTOP_CONFIG_SCHEMA,
        json!({ "streamApps": [stream_app], "iceServers": ice }),
    );
    assert_eq!(parsed["streamApps"], json!([stream_app]));
    assert_eq!(parsed["iceServers"], ice);
    let model = json!({ "provider": "codex", "model": "model", "future": true });
    assert_eq!(
        accepts(
            &host_settings::ORCHESTRATION_MODEL_REF_SCHEMA,
            model.clone()
        ),
        model
    );
}

#[test]
fn retains_desktop_configuration_denials() {
    let servers = vec![json!({ "urls": ["stun:example.com"] }); 9];
    for value in [
        json!({ "port": 0 }),
        json!({ "port": 65536 }),
        json!({ "bitrateMbps": 121 }),
        json!({ "encoder": "unknown" }),
        json!({ "iceServers": servers }),
    ] {
        rejects(&host_settings::REMOTE_DESKTOP_CONFIG_SCHEMA, value.clone());
        rejects(&host_settings::REMOTE_DESKTOP_CONFIG_PATCH_SCHEMA, value);
    }
}

#[test]
fn retains_required_model_identity_denial() {
    for value in [
        json!({ "provider": "", "model": "m" }),
        json!({ "provider": "p", "model": "" }),
        json!({ "model": "m" }),
    ] {
        rejects(&host_settings::ORCHESTRATION_MODEL_REF_SCHEMA, value);
    }
}

#[test]
fn shares_the_original_owner_lan_schema_objects_and_inferred_types() {
    assert_same_schema("host_config", "owner_lan", "OWNER_LAN_SELECTION_SCHEMA");
    assert_same_schema("host_config", "owner_lan", "OWNER_LAN_CONFIG_SCHEMA");
}

#[test]
fn retains_explicit_disablement_and_complete_private_lan_enablement() {
    let config = &host_config::OWNER_LAN_CONFIG_SCHEMA;
    assert_eq!(
        accepts(config, json!({ "enabled": false })),
        json!({ "enabled": false })
    );
    for address in ["10.2.3.4", "172.16.0.1", "172.31.255.255", "192.168.1.2"] {
        let parsed = accepts(
            config,
            json!({ "enabled": true, "interfaceName": " Ethernet ", "address": address, "port": 6792 }),
        );
        assert_eq!(
            parsed,
            json!({ "enabled": true, "interfaceName": "Ethernet", "address": address, "port": 6792 })
        );
    }
    rejects(config, json!({ "enabled": true }));
    rejects(
        config,
        json!({ "enabled": false, "credential": "ungranted" }),
    );
}

fn denied(selection: Value) {
    rejects(&host_config::OWNER_LAN_SELECTION_SCHEMA, selection.clone());
    rejects(
        &host_config::OWNER_LAN_CONFIG_SCHEMA,
        with(&json!({ "enabled": true }), selection),
    );
}

#[test]
fn retains_private_lan_denial() {
    for address in [
        "127.0.0.1",
        "0.0.0.0",
        "8.8.8.8",
        "172.15.1.2",
        "172.32.1.2",
        "192.168.001.2",
        "host.local",
        "192.168.1.999",
    ] {
        denied(json!({ "interfaceName": "Ethernet", "address": address, "port": 6792 }));
    }
}

#[test]
fn retains_strict_selection_and_bound_denial() {
    for patch in [
        json!({ "port": 0 }),
        json!({ "port": 65536 }),
        json!({ "interfaceName": "" }),
        json!({ "interfaceName": "a".repeat(201) }),
        json!({ "credential": "ungranted" }),
    ] {
        let selection =
            json!({ "interfaceName": "Ethernet", "address": "192.168.1.2", "port": 6792 });
        denied(with(&selection, patch));
    }
}
