//! Counterpart of `preview_notification` tests.

use amble_protocol::logic::devices::connect::notifications::{
    build_preview_notification_payload as build, is_preview_notification_data as is_data,
    PreviewNotification,
};
use serde_json::{json, Value};

use crate::client_preview::with;

fn data() -> Value {
    json!({
        "serverId": "srv-1",
        "workspaceId": "workspace-1",
        "scriptName": "preview",
        "preview": "ready",
    })
}

fn input(script_name: &'static str, state: &'static str) -> PreviewNotification<'static> {
    PreviewNotification {
        server_id: "srv-1",
        workspace_id: "workspace-1",
        script_name,
        state,
        ..PreviewNotification::default()
    }
}

#[test]
fn accepts_a_complete_preview_notification_payload() {
    assert!(is_data(&data()));
}

#[test]
fn rejects_payloads_missing_a_target_or_carrying_an_unknown_state() {
    assert!(!is_data(&Value::Null));
    assert!(!is_data(&with(&data(), json!({ "preview": "starting" }))));
    assert!(!is_data(&with(&data(), json!({ "workspaceId": "  " }))));
}

#[test]
fn builds_the_default_preview_ready_notification_with_its_port() {
    let payload = build(&PreviewNotification {
        port: Some(5173.0),
        ..input("preview", "ready")
    });
    assert_eq!(
        payload,
        json!({ "title": "Preview ready", "body": "Ready on port 5173.", "data": data() })
    );
}

#[test]
fn names_a_custom_service_and_its_failure_exit_code() {
    let payload = build(&PreviewNotification {
        exit_code: Some(1.0),
        ..input("api", "failed")
    });
    assert_eq!(
        payload,
        json!({
            "title": "Service failed",
            "body": "api exited with code 1.",
            "data": with(&data(), json!({ "scriptName": "api", "preview": "failed" })),
        })
    );
}

#[test]
fn falls_back_to_generic_copy_without_a_port_or_exit_code() {
    assert_eq!(build(&input("preview", "ready"))["body"], "Ready to view.");
    assert_eq!(
        build(&input("preview", "failed"))["body"],
        "stopped unexpectedly."
    );
}
