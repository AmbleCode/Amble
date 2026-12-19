//! `src/app-build.test.ts`.

use amble_protocol::generated::app_build::APP_BUILD_PROGRESS_SCHEMA as PROGRESS;
use amble_protocol::generated::messages::SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO;
use amble_protocol::logic::code::app_build::{read_app_build_record, APP_BUILD_LABEL};
use serde_json::{json, Value};

use crate::support::*;

fn state() -> Value {
    json!({
        "approach": "step-by-step", "phase": "review", "summary": "Review your habit tracker plan",
        "requirements": [{ "id": "habits", "title": "Create and save habits", "status": "pending" }],
        "checkpoint": { "id": "plan", "nextStep": "Build and check habit creation and persistence" },
    })
}

fn requirement(patch: Value) -> Value {
    with(&state()["requirements"][0], patch)
}

/// TS: server-info remains valid when the older host omits app-build support
#[test]
#[ignore = "needs messages.transform.c9e215dc1f, ported with the messages domain"]
fn server_info_without_app_build_support_stays_valid() {
    let old = parsed(
        &SERVER_INFO,
        &json!({ "status": "server_info", "serverId": "old-host" }),
    );
    assert!(old["features"].get("appBuildProgress").is_none());
    let new = parsed(
        &SERVER_INFO,
        &json!({
            "status": "server_info", "serverId": "new-host",
            "features": { "appBuildProgress": true },
        }),
    );
    assert_eq!(new["features"]["appBuildProgress"], true);
}

/// TS: optional progress remains compatible with missing, unknown, or damaged labels
#[test]
fn damaged_labels_read_as_no_record() {
    let label = |value: String| json!({ APP_BUILD_LABEL: value });
    let version_two = json!({ "version": 2, "revision": 1, "state": state() });
    for labels in [
        None,
        Some(json!({})),
        Some(label("{".to_owned())),
        Some(label("x".repeat(32769))),
        Some(label(version_two.to_string())),
    ] {
        assert_eq!(read_app_build_record(labels.as_ref()), None);
    }
    let record = json!({ "version": 1, "revision": 3, "state": state() });
    let labels = with(
        &label(record.to_string()),
        json!({ "unrelated": "retained" }),
    );
    assert_eq!(read_app_build_record(Some(&labels)), Some(record));
}

/// TS: review requires a checkpoint and other phases cannot retain one
#[test]
fn only_review_keeps_a_checkpoint() {
    assert_rejects(
        &PROGRESS,
        &with(&state(), json!({ "checkpoint": UNDEFINED })),
    );
    let building = with(&state(), json!({ "phase": "building" }));
    assert_rejects(&PROGRESS, &building);
    assert_accepts(
        &PROGRESS,
        &with(&building, json!({ "checkpoint": UNDEFINED })),
    );
}

/// TS: verified requirements need evidence and blocked or untested scope cannot be ready
#[test]
fn ready_needs_verified_evidence() {
    assert_rejects(
        &PROGRESS,
        &with(
            &state(),
            json!({ "requirements": [requirement(json!({ "status": "verified" }))] }),
        ),
    );
    let ready = |requirement: Value| {
        with(
            &state(),
            json!({
                "phase": "ready-for-review", "checkpoint": UNDEFINED,
                "requirements": [requirement],
            }),
        )
    };
    for status in ["pending", "implemented", "blocked"] {
        let item = requirement(json!({
            "status": status, "evidence": "Checked only the page load",
        }));
        assert_rejects(&PROGRESS, &ready(item));
    }
    let verified = requirement(json!({
        "status": "verified", "evidence": "Created a habit; reloaded and confirmed it persisted",
    }));
    assert_accepts(&PROGRESS, &ready(verified));
}

/// TS: bounded unique requirements reject duplicate identity and unknown fields
#[test]
fn requirements_are_bounded_and_unique() {
    let item = &state()["requirements"][0];
    for patch in [
        json!({ "requirements": [item, item] }),
        json!({ "approved": true }),
        json!({ "summary": "s".repeat(501) }),
    ] {
        assert_rejects(&PROGRESS, &with(&state(), patch));
    }
}
