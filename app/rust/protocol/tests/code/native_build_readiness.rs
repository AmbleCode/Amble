//! `src/native-build-readiness.test.ts`.

use amble_protocol::generated::native_build_readiness::{
    NATIVE_BUILD_READINESS_CANCEL_REQUEST_SCHEMA as CANCEL,
    NATIVE_BUILD_READINESS_INSPECT_REQUEST_SCHEMA as INSPECT,
    NATIVE_BUILD_READINESS_REPORT_SCHEMA as REPORT,
    NATIVE_BUILD_READINESS_REQUIREMENT_SCHEMA as REQUIREMENT,
};
use amble_protocol::logic::code::native_build_readiness::{
    native_build_readiness_aggregate as aggregate,
    same_native_build_readiness_binding as same_binding,
};
use serde_json::{json, Value};

use crate::support::*;

const INSPECTION: &str = "00000000-0000-4000-8000-000000000001";

fn peer() -> Value {
    json!({ "serverId": "mac", "projectId": "project", "workspaceId": "workspace" })
}

fn binding() -> Value {
    json!({
        "source": peer(), "target": peer(), "sourceDigest": null,
        "intent": { "kind": "simulator-preview", "nativeTargetId": "ios_target" },
    })
}

/// TS: readiness schemas preserve exact operation binding and refuse caller paths/code
#[test]
fn requests_preserve_the_binding_and_refuse_caller_code() {
    let request = json!({
        "type": "native.build.readiness.inspect.request", "requestId": "request",
        "inspectionId": INSPECTION, "workspaceId": "workspace", "binding": binding(),
        "sourceReceipt": null,
    });
    assert_unchanged(&INSPECT, &request);
    for extra in [
        json!({ "root": "/private" }),
        json!({ "allowProjectCode": true }),
        json!({ "command": "sudo" }),
    ] {
        assert_rejects(&INSPECT, &with(&request, extra));
    }
    let intent = with(&binding()["intent"], json!({ "method": "ad-hoc" }));
    let widened = with(&binding(), json!({ "intent": intent }));
    assert_rejects(&INSPECT, &with(&request, json!({ "binding": widened })));
    assert_rejects(
        &CANCEL,
        &with(
            &request,
            json!({ "type": "native.build.readiness.cancel.request" }),
        ),
    );
}

/// TS: all five item statuses remain distinct and optional/not-required cannot grant readiness
#[test]
fn five_statuses_stay_distinct() {
    for status in ["ready", "missing", "unknown", "unsupported", "not-required"] {
        let item = json!({
            "id": "signing", "status": status, "required": true,
            "code": "NATIVE_BUILD_READINESS_UNKNOWN", "recovery": null,
        });
        assert_eq!(parsed(&REQUIREMENT, &item)["status"], status);
    }
    let row = json!({
        "id": "signing", "status": "not-required", "required": true,
        "code": "NATIVE_BUILD_READINESS_NOT_REQUIRED", "recovery": null,
    });
    for (patch, expected) in [
        (json!({}), "unavailable"),
        (json!({ "required": false }), "unavailable"),
        (json!({ "status": "missing" }), "needs-setup"),
        (json!({ "status": "unsupported" }), "unsupported"),
    ] {
        assert_eq!(aggregate(&[with(&row, patch)]), expected);
    }
}

/// TS: reports are bounded strict DTOs and selected source/target/intent differences are material
#[test]
fn reports_are_bounded_and_differences_material() {
    let row = json!({
        "id": "source", "status": "ready", "required": true,
        "code": "NATIVE_BUILD_READINESS_CHECKED", "recovery": null,
    });
    let report = json!({
        "kind": "report", "inspectionId": INSPECTION, "binding": binding(),
        "selectionRevision": "selection", "checkedAt": "2026-10-24T12:00:00.000Z",
        "status": "ready", "requirements": [row],
    });
    assert_accepts(&REPORT, &report);
    assert_rejects(
        &REPORT,
        &with(&report, json!({ "requirements": vec![row.clone(); 33] })),
    );
    let detailed = with(&row, json!({ "detail": "secret output" }));
    assert_rejects(
        &REPORT,
        &with(&report, json!({ "requirements": [detailed] })),
    );
    for patch in [
        json!({ "target": with(&peer(), json!({ "serverId": "other" })) }),
        json!({ "sourceDigest": "a".repeat(64) }),
        json!({ "intent": with(&binding()["intent"], json!({ "updateMode": "live" })) }),
    ] {
        assert!(!same_binding(&binding(), &with(&binding(), patch)));
    }
}
