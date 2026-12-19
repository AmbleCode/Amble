//! Counterpart of `native-build-readiness.test.ts`.

use amble_protocol::generated::native_build_readiness as schemas;
use amble_protocol::logic::devices::screen::{
    native_build_readiness_aggregate, same_native_build_readiness_binding,
};
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn peer() -> Value {
    json!({ "serverId": "mac", "projectId": "project", "workspaceId": "workspace" })
}

fn intent() -> Value {
    json!({ "kind": "simulator-preview", "nativeTargetId": "ios_target" })
}

fn binding() -> Value {
    json!({ "source": peer(), "target": peer(), "sourceDigest": null, "intent": intent() })
}

const INSPECTION_ID: &str = "00000000-0000-4000-8000-000000000001";

#[test]
fn readiness_schemas_preserve_exact_operation_binding_and_refuse_caller_paths_code() {
    let request = json!({
        "type": "native.build.readiness.inspect.request",
        "requestId": "request",
        "inspectionId": INSPECTION_ID,
        "workspaceId": "workspace",
        "binding": binding(),
        "sourceReceipt": null,
    });
    let inspect = &schemas::NATIVE_BUILD_READINESS_INSPECT_REQUEST_SCHEMA;
    assert_eq!(parsed(inspect, &request), request);
    for extra in [
        json!({ "root": "/private" }),
        json!({ "allowProjectCode": true }),
        json!({ "command": "sudo" }),
    ] {
        rejects(inspect, &with(&request, extra));
    }
    let method = with(&intent(), json!({ "method": "ad-hoc" }));
    let changed = with(&binding(), json!({ "intent": method }));
    rejects(inspect, &with(&request, json!({ "binding": changed })));
    let cancel = json!({ "type": "native.build.readiness.cancel.request" });
    rejects(
        &schemas::NATIVE_BUILD_READINESS_CANCEL_REQUEST_SCHEMA,
        &with(&request, cancel),
    );
}

#[test]
fn all_five_item_statuses_remain_distinct_and_optional_not_required_cannot_grant_readiness() {
    for status in ["ready", "missing", "unknown", "unsupported", "not-required"] {
        let value = parsed(
            &schemas::NATIVE_BUILD_READINESS_REQUIREMENT_SCHEMA,
            &json!({
                "id": "signing",
                "status": status,
                "required": true,
                "code": "NATIVE_BUILD_READINESS_UNKNOWN",
                "recovery": null,
            }),
        );
        assert_eq!(value["status"], status);
    }
    let row = json!({
        "id": "signing",
        "status": "not-required",
        "required": true,
        "code": "NATIVE_BUILD_READINESS_NOT_REQUIRED",
        "recovery": null,
    });
    let aggregate = |patch| native_build_readiness_aggregate(&[with(&row, patch)]);
    assert_eq!(aggregate(json!({})), "unavailable");
    assert_eq!(aggregate(json!({ "required": false })), "unavailable");
    assert_eq!(aggregate(json!({ "status": "missing" })), "needs-setup");
    assert_eq!(aggregate(json!({ "status": "unsupported" })), "unsupported");
}

#[test]
fn reports_are_bounded_strict_dtos_and_selected_source_target_intent_differences_are_material() {
    let row = json!({
        "id": "source",
        "status": "ready",
        "required": true,
        "code": "NATIVE_BUILD_READINESS_CHECKED",
        "recovery": null,
    });
    let report = json!({
        "kind": "report",
        "inspectionId": INSPECTION_ID,
        "binding": binding(),
        "selectionRevision": "selection",
        "checkedAt": "2026-10-24T12:00:00.000Z",
        "status": "ready",
        "requirements": [row],
    });
    let schema = &schemas::NATIVE_BUILD_READINESS_REPORT_SCHEMA;
    accepts(schema, &report);
    let many = vec![row.clone(); 33];
    rejects(schema, &with(&report, json!({ "requirements": many })));
    let detailed = with(&row, json!({ "detail": "secret output" }));
    rejects(
        schema,
        &with(&report, json!({ "requirements": [detailed] })),
    );
    for patch in [
        json!({ "target": with(&peer(), json!({ "serverId": "other" })) }),
        json!({ "sourceDigest": "a".repeat(64) }),
        json!({ "intent": with(&intent(), json!({ "updateMode": "live" })) }),
    ] {
        let other = with(&binding(), patch);
        assert!(!same_native_build_readiness_binding(&binding(), &other));
    }
}
