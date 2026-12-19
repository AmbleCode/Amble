//! `src/project-tool-profiles.test.ts`.

use amble_protocol::generated::host_settings::{
    PROJECT_APP_LAUNCH_PROFILE_SCHEMA as PROFILE, REMOTE_DESKTOP_STREAM_APP_SCHEMA as APP,
};
use serde_json::json;

use crate::support::*;

/// TS: owner launch profiles retain bounded literal argument vectors and older saved apps
#[test]
#[ignore = "needs host_settings.super_refine.eaad60d79e, ported with the accounts domain"]
fn profiles_keep_literal_arguments_and_older_apps() {
    let app = json!({ "id": "photoshop", "kind": "file", "targetRef": "C:/Apps/Photoshop.exe" });
    assert_unchanged(&APP, &app);
    let launch = json!({
        "target": "file", "arguments": ["{file}"], "extensions": [".psd", ".psb"],
    });
    let with_tool = with(
        &app,
        json!({ "projectTool": "photoshop", "projectLaunch": launch }),
    );
    assert_eq!(parsed(&APP, &with_tool)["projectLaunch"], launch);
    assert_unchanged(
        &PROFILE,
        &json!({ "target": "project", "arguments": ["-projectPath", "{project}"] }),
    );
}

/// TS: rejects partial, unknown, embedded, wrong-target and oversized launch placeholders
#[test]
#[ignore = "needs host_settings.super_refine.eaad60d79e, ported with the accounts domain"]
fn rejects_bad_placeholders() {
    let mut oversized = vec!["{file}"];
    oversized.extend(["extra"; 64]);
    for profile in [
        json!({ "target": "file", "arguments": ["{project}"] }),
        json!({ "target": "project", "arguments": ["{file}", "{project}"] }),
        json!({ "target": "file", "arguments": ["--file={file}"] }),
        json!({ "target": "file", "arguments": ["{file}", "{unknown}"] }),
        json!({ "target": "file", "arguments": ["{file}", "bad\0value"] }),
        json!({ "target": "file", "arguments": oversized }),
        json!({ "target": "file", "arguments": ["{file}"], "extensions": ["*.psd"] }),
    ] {
        assert_rejects(&PROFILE, &profile);
    }
}
