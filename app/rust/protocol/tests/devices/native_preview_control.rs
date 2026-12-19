//! Counterpart of `native-preview-control.test.ts`.

use amble_protocol::generated::native_preview_control as schemas;
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn base() -> Value {
    json!({
        "type": "native.preview.control.request",
        "requestId": "req-1",
        "workspaceId": "workspace",
    })
}

fn action(action: Value) -> Value {
    with(&base(), json!({ "action": action }))
}

fn request_accepts(value: &Value) {
    accepts(&schemas::NATIVE_PREVIEW_CONTROL_REQUEST_SCHEMA, value);
}

fn request_rejects(value: &Value) {
    rejects(&schemas::NATIVE_PREVIEW_CONTROL_REQUEST_SCHEMA, value);
}

fn request_parsed(value: &Value) -> Value {
    parsed(&schemas::NATIVE_PREVIEW_CONTROL_REQUEST_SCHEMA, value)
}

fn response(result: Value) -> Value {
    json!({
        "type": "native.preview.control.response",
        "payload": { "requestId": "req-1", "workspaceId": "workspace", "result": result },
    })
}

#[test]
fn runtime_and_timeline_contracts_are_independent_bounded_and_contain_no_arbitrary_app_text() {
    let record = json!({
        "sequence": 1,
        "observedAt": 1000,
        "source": "flutter",
        "level": "error",
        "code": "APP_TYPE_ERROR",
        "occurrences": 1,
        "location": { "path": "lib/main.dart", "line": 4 },
    });
    let runtime = json!({
        "sequence": 1,
        "state": "streaming",
        "truncated": false,
        "suppressedCount": 0,
        "records": [record],
    });
    let step = json!({
        "sequence": 1,
        "step": "build",
        "status": "succeeded",
        "observedAt": 1020,
        "startedAt": 1000,
        "finishedAt": 1020,
        "durationMs": 20,
    });
    let current = json!({
        "id": "build:1",
        "targetId": "flutter_ios",
        "revision": 1,
        "startedAt": 1000,
        "finishedAt": 1020,
        "outcome": "succeeded",
        "steps": [step],
    });
    let timeline = json!({ "sequence": 2, "truncated": false, "current": current });
    let console = &schemas::NATIVE_RUNTIME_CONSOLE_SCHEMA;
    let build = &schemas::NATIVE_BUILD_TIMELINE_SCHEMA;
    accepts(console, &runtime);
    accepts(build, &timeline);
    rejects(console, &with(&runtime, json!({ "rawOutput": "secret" })));
    let secret = with(&record, json!({ "code": "arbitrary secret" }));
    rejects(console, &with(&runtime, json!({ "records": [secret] })));
    let records = vec![record.clone(); 129];
    rejects(console, &with(&runtime, json!({ "records": records })));
    let long = with(&current, json!({ "steps": vec![step.clone(); 33] }));
    rejects(build, &with(&timeline, json!({ "current": long })));
    for opt_ins in [
        json!({ "includeRuntimeConsole": true }),
        json!({ "includeBuildTimeline": true }),
        json!({ "includeRuntimeConsole": true, "includeBuildTimeline": true }),
    ] {
        let status = json!({ "action": { "kind": "status" } });
        request_accepts(&with(&with(&base(), opt_ins), status));
    }
    request_rejects(&action(
        json!({ "kind": "status", "includeRuntimeConsole": true }),
    ));
    request_accepts(&action(
        json!({ "kind": "inspect", "includeFlutter": true }),
    ));
    request_accepts(&action(json!({ "kind": "reload", "mode": "hot-restart" })));
}

#[test]
fn build_diagnostics_and_live_updates_are_optional_negotiated_additions() {
    let legacy = action(json!({ "kind": "status" }));
    assert_eq!(request_parsed(&legacy), legacy);
    let diagnostics = with(&legacy, json!({ "includeBuildDiagnostics": true }));
    let value = request_parsed(&diagnostics);
    assert_eq!(value["includeBuildDiagnostics"], true);
    request_rejects(&with(&legacy, json!({ "includeBuildDiagnostics": "true" })));
    for update_mode in ["live", "bundled"] {
        let schema = &schemas::NATIVE_PREVIEW_UPDATE_MODE_SCHEMA;
        assert_eq!(parsed(schema, &json!(update_mode)), update_mode);
        request_accepts(&action(
            json!({ "kind": "start", "targetId": "ios_app", "updateMode": update_mode }),
        ));
    }
    request_rejects(&action(
        json!({ "kind": "start", "targetId": "ios_app", "updateMode": "clean" }),
    ));
}

#[test]
fn diagnostic_contracts_reject_raw_messages_escaped_locations_invalid_bounds_and_oversize() {
    let issue = json!({
        "severity": "error",
        "message": "Unresolved reference.",
        "location": { "path": "src/Main.kt", "line": 12, "column": 3 },
    });
    let snapshot = json!({
        "stage": "compiling",
        "completedUnits": 2,
        "sequence": 1,
        "truncated": false,
        "issues": [issue],
    });
    let schema = &schemas::NATIVE_BUILD_DIAGNOSTICS_SCHEMA;
    accepts(schema, &snapshot);
    let issues = |list: Vec<Value>| with(&snapshot, json!({ "issues": list }));
    let located = |location: Value| with(&issue, json!({ "location": location }));
    let message = json!({ "message": "arbitrary compiler secret=private" });
    let mut changed = vec![
        issues(vec![with(&issue, message)]),
        issues(vec![issue.clone(); 65]),
        with(&snapshot, json!({ "completedUnits": -1 })),
        with(&snapshot, json!({ "sequence": 9_007_199_254_740_992_u64 })),
    ];
    for path in [
        "/private/Main.kt",
        "C:/private/Main.kt",
        "../Main.kt",
        "src/../Main.kt",
        "src\\Main.kt",
        "src/\nMain.kt",
    ] {
        changed.push(issues(vec![located(json!({ "path": path }))]));
    }
    changed.push(issues(vec![located(
        json!({ "path": "Main.kt", "line": 0 }),
    )]));
    let long = format!("{}.kt", "界".repeat(490));
    changed.push(issues(vec![located(json!({ "path": long })); 64]));
    for value in changed {
        rejects(schema, &value);
    }
}

#[test]
fn watch_opt_in_is_optional_and_does_not_authorize_expo_watch_generation_or_caller_paths() {
    for valid in [
        json!({ "kind": "inspect", "includeWatchos": true }),
        json!({ "kind": "start", "targetId": "watchos_target", "includeWatchos": true }),
    ] {
        assert_eq!(request_parsed(&action(valid.clone()))["action"], valid);
    }
    for invalid in [
        json!({ "kind": "inspect", "includeWatchos": "yes" }),
        json!({ "kind": "project-prepare", "platform": "watchos" }),
        json!({
            "kind": "start",
            "targetId": "watchos_target",
            "includeWatchos": true,
            "projectPath": "/elsewhere",
        }),
    ] {
        request_rejects(&action(invalid));
    }
}

#[test]
fn tab_identity_is_optional_for_legacy_peers_bounded_and_echoed_on_scoped_responses() {
    let legacy = action(json!({ "kind": "inspect" }));
    assert_eq!(request_parsed(&legacy), legacy);
    let patch = json!({ "previewId": "phone_1", "action": { "kind": "close" } });
    let closing = with(&legacy, patch);
    assert_eq!(request_parsed(&closing)["previewId"], "phone_1");
    for preview_id in [String::new(), "../phone".to_owned(), "x".repeat(65)] {
        request_rejects(&with(&legacy, json!({ "previewId": preview_id })));
    }
    let value = parsed(
        &schemas::NATIVE_PREVIEW_CONTROL_RESPONSE_SCHEMA,
        &json!({
            "type": "native.preview.control.response",
            "payload": {
                "requestId": "req-1",
                "workspaceId": "workspace",
                "previewId": "phone_1",
                "result": { "ok": true },
            },
        }),
    );
    assert_eq!(value["payload"]["previewId"], "phone_1");
}

#[test]
fn setup_acceptance_binds_exact_terms_and_artifact_without_caller_supplied_paths() {
    let acceptance = json!({
        "artifactId": "android-tools",
        "version": "15859902",
        "sourceUrl": "https://dl.google.com/android/repository/tool.zip",
        "sha256": "a".repeat(64),
        "licenseTextDigest": "b".repeat(64),
        "accepted": true,
    });
    let install = |value: &Value| action(json!({ "kind": "setup-install", "acceptance": value }));
    request_accepts(&install(&acceptance));
    for patch in [
        json!({ "sha256": "bad" }),
        json!({ "installationRoot": "../escape" }),
        json!({ "licenseTextDigest": "" }),
        json!({ "accepted": "yes" }),
    ] {
        request_rejects(&install(&with(&acceptance, patch)));
    }
}

#[test]
fn accepts_bounded_host_device_discovery_and_rejects_malformed_or_oversized_inventories() {
    let devices = action(json!({ "kind": "devices" }));
    assert_eq!(
        request_parsed(&devices)["action"],
        json!({ "kind": "devices" })
    );
    let found = response(json!({
        "ok": true,
        "devices": [{ "id": "ios_sim_1", "platform": "ios", "label": "iPhone 16 / iOS 27.0" }],
    }));
    let schema = &schemas::NATIVE_PREVIEW_CONTROL_RESPONSE_SCHEMA;
    let value = parsed(schema, &found);
    assert_eq!(value["payload"]["result"], found["payload"]["result"]);
    rejects(
        schema,
        &response(json!({
            "ok": true,
            "devices": [{ "id": "ios_sim_1", "platform": "ios", "label": "x".repeat(257) }],
        })),
    );
    let many: Vec<Value> = (0..33)
        .map(|index| {
            json!({ "id": format!("device_{index}"), "platform": "android", "label": "Emulator" })
        })
        .collect();
    rejects(schema, &response(json!({ "ok": true, "devices": many })));
}

#[test]
fn accepts_bounded_inspect_and_debug_start_requests() {
    request_accepts(&action(json!({ "kind": "inspect" })));
    request_accepts(&action(json!({
        "kind": "start",
        "targetId": "android",
        "variant": "debug",
        "scheme": "Demo",
    })));
}

#[test]
fn wear_negotiation_is_optional_typed_and_does_not_permit_wear_project_generation_or_paths() {
    let inspect = json!({ "kind": "inspect", "includeWearos": true });
    assert_eq!(request_parsed(&action(inspect.clone()))["action"], inspect);
    request_accepts(&action(json!({
        "kind": "start",
        "targetId": "wearos_test",
        "variant": "debug",
        "includeWearos": true,
    })));
    for invalid in [
        json!({ "kind": "inspect", "includeWearos": "true" }),
        json!({ "kind": "project-prepare", "platform": "wearos" }),
        json!({
            "kind": "start",
            "targetId": "wearos_test",
            "includeWearos": true,
            "systemImage": "../outside",
        }),
        json!({
            "kind": "start",
            "targetId": "wearos_test",
            "includeWearos": true,
            "deviceProfile": "wearos_square",
        }),
    ] {
        request_rejects(&action(invalid));
    }
}

#[test]
fn rejects_paths_environment_fields_extra_fields_and_non_debug_variants() {
    let status = action(json!({ "kind": "status" }));
    request_rejects(&with(&status, json!({ "workspaceId": "../secret" })));
    request_rejects(&with(&status, json!({ "env": { "SECRET": "x" } })));
    request_rejects(&action(
        json!({ "kind": "start", "targetId": "android", "variant": "release" }),
    ));
    request_accepts(&action(
        json!({ "kind": "start", "targetId": "android", "variant": "freeDebug" }),
    ));
}

#[test]
fn bounds_inventory_and_accepts_fixed_response_errors() {
    let denied = response(json!({ "ok": false, "code": "NATIVE_TARGET_DENIED" }));
    let schema = &schemas::NATIVE_PREVIEW_CONTROL_RESPONSE_SCHEMA;
    let value = parsed(schema, &denied);
    assert_eq!(value["payload"]["result"], denied["payload"]["result"]);
    let raw = json!({ "ok": false, "code": "raw stack" });
    rejects(schema, &response(raw));
}

#[test]
fn reports_bounded_android_sdk_package_status_without_archive_hashes_or_arbitrary_errors() {
    let package = json!({
        "id": "platforms;android-36",
        "revision": "2",
        "licenseId": "android-sdk-license",
        "bytes": 65878410,
        "state": "acquisition-blocked",
        "reason": "sha256-unavailable",
    });
    let url = "https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip";
    let setup = json!({
        "artifactId": "android-command-line-tools",
        "version": "15859902",
        "sourceUrl": url,
        "sha256": "a".repeat(64),
        "licenseTextDigest": "b".repeat(64),
        "licenseText": "terms",
        "bytes": 155655386,
        "status": "installed",
        "packages": [package],
    });
    let schema = &schemas::NATIVE_PREVIEW_CONTROL_RESPONSE_SCHEMA;
    accepts(schema, &response(json!({ "ok": true, "setup": setup })));
    let package = with(&package, json!({ "reason": "raw stack" }));
    let raw = with(&setup, json!({ "packages": [package] }));
    rejects(schema, &response(json!({ "ok": true, "setup": raw })));
}

#[test]
fn accepts_whitelisted_native_failure_diagnostics_without_raw_text() {
    let state = json!({
        "projectId": "project",
        "workspaceId": "workspace",
        "targetId": "android",
        "revision": 2,
        "phase": "failed",
        "code": "ANDROID_DEVICE_FAILED",
    });
    let failed = response(json!({ "ok": true, "state": state }));
    let schema = &schemas::NATIVE_PREVIEW_CONTROL_RESPONSE_SCHEMA;
    assert_eq!(parsed(schema, &failed), failed);
    let raw = with(&state, json!({ "code": "secret/path" }));
    rejects(schema, &response(json!({ "ok": true, "state": raw })));
}
