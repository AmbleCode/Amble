//! Counterpart of `paired_devices` tests.

use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND, SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::paired_devices::{
    PAIRED_DEVICE_OPERATION_SCHEMA as OPERATION, PAIRED_DEVICE_RESULT_SCHEMA as RESULT,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects};

#[test]
fn new_requests_register_alongside_existing_preview_access() {
    let request = parsed(
        &INBOUND,
        &json!({
            "type": "paired.devices.request",
            "requestId": "request",
            "operation": { "action": "network-state", "input": {} },
        }),
    );
    assert_eq!(request["type"], "paired.devices.request");
    let legacy = parsed(
        &INBOUND,
        &json!({ "type": "preview.access.state.request", "requestId": "legacy" }),
    );
    assert_eq!(legacy["type"], "preview.access.state.request");
}

#[test]
fn strict_operations_cannot_issue_owner_invitations_or_accept_extra_authority() {
    rejects(
        &OPERATION,
        &json!({ "action": "owner-approve", "input": { "label": "Owner" } }),
    );
    rejects(
        &OPERATION,
        &json!({ "action": "network-state", "input": {}, "owner": true }),
    );
    rejects(
        &OPERATION,
        &json!({ "action": "network-save", "input": {} }),
    );
}

fn network_save(address: &str, port: Value) -> Value {
    json!({
        "action": "network-save",
        "input": {
            "owner": {
                "enabled": true,
                "interfaceName": "Ethernet",
                "address": address,
                "port": port,
            },
        },
    })
}

#[test]
fn network_drafts_reject_invalid_ports() {
    for port in [json!(0), json!(65536), json!(1.5)] {
        rejects(&OPERATION, &network_save("192.168.1.3", port));
    }
}

#[test]
#[ignore = "needs host_config.refine.a211bb3140 (private LAN address) of the accounts domain"]
fn network_drafts_reject_public_addresses() {
    rejects(&OPERATION, &network_save("8.8.8.8", json!(6792)));
}

#[test]
fn response_bounds_reject_oversized_lists_before_ui_consumption() {
    let principals: Vec<Value> = (0..257)
        .map(|index| json!({ "id": index.to_string(), "label": "Device", "permissions": [] }))
        .collect();
    rejects(
        &RESULT,
        &json!({
            "action": "state",
            "value": {
                "serverId": "host",
                "permissions": [],
                "principals": principals,
                "projects": [],
            },
        }),
    );
    let response = parsed(
        &OUTBOUND,
        &json!({
            "type": "paired.devices.response",
            "payload": {
                "requestId": "request",
                "result": { "action": "wake", "value": { "ok": true } },
            },
        }),
    );
    assert_eq!(response["type"], "paired.devices.response");
}
