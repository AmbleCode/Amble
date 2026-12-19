//! Counterpart of `native-browser-lan.test.ts`.

use amble_protocol::generated::native_browser_lan as schemas;
use amble_protocol::logic::devices::screen::native_browser_lan_proof_message;
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn binding() -> Value {
    json!({
        "serverId": "host",
        "deviceId": "device-1",
        "projectId": "project-1",
        "workspaceId": "workspace-1",
        "scriptName": "native-target",
        "targetId": "target-1",
        "grant": "view",
    })
}

#[test]
fn canonical_native_proof_binds_every_host_device_and_grant_field() {
    let proof =
        |binding: &Value, window| native_browser_lan_proof_message(binding, window).unwrap();
    let message = proof(&binding(), 100.0);
    for field in [
        "serverId",
        "deviceId",
        "projectId",
        "workspaceId",
        "scriptName",
        "targetId",
    ] {
        let other = with(&binding(), json!({ field: "other" }));
        assert_ne!(proof(&other, 100.0), message);
    }
    let control = with(&binding(), json!({ "grant": "control" }));
    assert_ne!(proof(&control, 100.0), message);
    assert_ne!(proof(&binding(), 101.0), message);
    // The exact bytes TypeScript signs.
    assert_eq!(
        message,
        "lyre.browser.preview.native-lan.v1\0[\"host\",\"device-1\",\"project-1\",\
         \"workspace-1\",\"native-target\",\"target-1\",\"view\",100]"
    );
}

#[test]
fn malformed_and_ambiguous_proof_metadata_is_bounded_before_authentication() {
    for proof in [
        String::new(),
        format!("np1.device.01.{}", "a".repeat(43)),
        format!("np1.device.NaN.{}", "a".repeat(43)),
        format!("np1.device.1000000000000.{}", "a".repeat(43)),
        format!("np1.{}.1.{}", "d".repeat(201), "a".repeat(43)),
        format!("np1.device.1.{}", "a".repeat(44)),
    ] {
        rejects(&schemas::NATIVE_BROWSER_LAN_PROOF_SCHEMA, &json!(proof));
    }
    for bad in [
        String::new(),
        "x\0y".to_owned(),
        "x\ny".to_owned(),
        "x".repeat(201),
    ] {
        rejects(
            &schemas::NATIVE_BROWSER_LAN_BINDING_SCHEMA,
            &with(&binding(), json!({ "projectId": bad })),
        );
    }
    for window in [f64::NAN, f64::INFINITY, -1.0, 1.5] {
        assert!(native_browser_lan_proof_message(&binding(), window).is_err());
    }
}
