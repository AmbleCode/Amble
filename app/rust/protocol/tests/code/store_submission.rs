//! `src/store-submission.test.ts`.

use amble_protocol::generated::store_submission::{
    DESKTOP_RELEASE_INSPECT_RESPONSE_SCHEMA as DESKTOP_RESPONSE,
    STORE_ACTIONS_LIST_REQUEST_SCHEMA as ACTIONS_LIST,
    STORE_ACTION_CATALOG_ENTRY_SCHEMA as CATALOG_ENTRY, STORE_ACTION_RESPONSE_SCHEMA as ACTION,
    STORE_RELEASE_INSPECT_REQUEST_SCHEMA as INSPECT, STORE_RELEASE_RUN_REQUEST_SCHEMA as RELEASE,
    STORE_SCAFFOLD_ITEM_SCHEMA as SCAFFOLD, STORE_SCRIPT_RUN_REQUEST_SCHEMA as SCRIPT_RUN,
    WEB_PROVIDER_STATUS_SCHEMA as PROVIDER, WEB_RELEASE_INSPECT_REQUEST_SCHEMA as WEB_INSPECT,
    WEB_SETUP_REQUEST_SCHEMA as SETUP,
};
use amble_protocol::{Schema, Wire};
use serde_json::{json, Value};

use crate::support::*;

fn base() -> Value {
    json!({ "cwd": "/project", "sourceChoice": "current-tree", "requestId": "request-1" })
}

/// TS: provider setup requires explicit confirmation and accepts only fixed actions and providers
#[test]
fn provider_setup_needs_confirmation() {
    let input = json!({
        "type": "publish.web.setup.request", "cwd": "/project", "provider": "vercel",
        "action": "login", "requestId": "setup",
    });
    assert_rejects(&SETUP, &input);
    for patch in [
        json!({ "confirm": false }),
        json!({ "action": "deploy", "confirm": true }),
        json!({ "provider": "arbitrary", "confirm": true }),
    ] {
        assert_rejects(&SETUP, &with(&input, patch));
    }
    let extra = with(&input, json!({ "confirm": true, "command": "arbitrary" }));
    assert!(parsed(&SETUP, &extra).get("command").is_none());
}

/// TS: CLI account inspection is opt-in and older provider statuses still parse
#[test]
fn cli_inspection_is_opt_in() {
    let request = json!({
        "type": "publish.web.inspect.request", "cwd": "/project", "requestId": "inspect",
    });
    assert!(parsed(&WEB_INSPECT, &request)
        .get("includeCliConnection")
        .is_none());
    let including = with(&request, json!({ "includeCliConnection": true }));
    assert_eq!(
        parsed(&WEB_INSPECT, &including)["includeCliConnection"],
        true
    );
    let status = json!({
        "id": "vercel", "label": "Vercel", "configured": false, "configPaths": [],
        "cliInstalled": false, "cliCommand": "vercel", "linked": false, "tokenSaved": false,
        "installRecipeId": null, "canDeploy": false, "nextStep": null, "detail": "",
    });
    assert!(parsed(&PROVIDER, &status).get("cliAuth").is_none());
    let authenticated = with(
        &status,
        json!({ "cliAuth": "authenticated", "connectionSupported": true }),
    );
    assert_eq!(
        parsed(&PROVIDER, &authenticated)["cliAuth"],
        "authenticated"
    );
}

fn needs_literal_true<T: Wire>(schema: &Schema<T>, value: &Value) {
    assert!(parsed(schema, value).get("allowProjectCode").is_none());
    let allowed = |flag: Value| with(value, json!({ "allowProjectCode": flag }));
    assert_eq!(
        parsed(schema, &allowed(json!(true)))["allowProjectCode"],
        true
    );
    assert_rejects(schema, &allowed(json!("true")));
    assert_rejects(schema, &allowed(json!(false)));
}

/// TS: project configuration execution requires literal true and is absent on legacy requests
#[test]
fn project_code_needs_literal_true() {
    let request = with(
        &base(),
        json!({ "type": "publish.store.inspect.request", "platform": "android" }),
    );
    let catalog = with(
        &base(),
        json!({ "type": "publish.store.actions.list.request" }),
    );
    needs_literal_true(&INSPECT, &request);
    needs_literal_true(&ACTIONS_LIST, &catalog);
}

/// TS: desktop command discovery is optional and uses the existing confirmed script request
#[test]
fn desktop_command_discovery_is_optional() {
    let response = json!({
        "type": "publish.desktop.inspect.response",
        "payload": {
            "status": "manual", "reason": "Use Custom", "nextStep": null, "configPath": null,
            "requestId": "inspect",
        },
    });
    assert!(parsed(&DESKTOP_RESPONSE, &response)["payload"]
        .get("scripts")
        .is_none());
    let scripts = json!([
        { "id": "build-win", "label": "Build Windows", "command": "npm run build:win" },
    ]);
    let payload = with(&response["payload"], json!({ "scripts": scripts }));
    assert_eq!(
        parsed(
            &DESKTOP_RESPONSE,
            &with(&response, json!({ "payload": payload }))
        )["payload"]["scripts"],
        scripts
    );
    let run = json!({
        "type": "publish.script.run.request", "cwd": "/project", "scriptId": "build-win",
        "requestId": "run",
    });
    assert_rejects(&SCRIPT_RUN, &run);
    let confirmed = with(&run, json!({ "confirm": true, "command": "ignored" }));
    assert!(parsed(&SCRIPT_RUN, &confirmed).get("command").is_none());
}

/// TS: catalog negotiation is additive and old requests retain version one
#[test]
fn catalog_negotiation_is_additive() {
    let request = json!({
        "type": "publish.store.actions.list.request", "cwd": "/project", "requestId": "catalog",
    });
    assert!(parsed(&ACTIONS_LIST, &request)
        .get("catalogVersion")
        .is_none());
    for version in [2, 3] {
        let asking = with(&request, json!({ "catalogVersion": version }));
        assert_eq!(parsed(&ACTIONS_LIST, &asking)["catalogVersion"], version);
    }
}

/// TS: starter previews remain compatible with hosts that omit content and requirements
#[test]
fn starter_previews_may_omit_content() {
    let item = json!({
        "id": "ios-snapfile", "label": "Snapfile", "path": "Snapfile", "exists": false,
    });
    assert!(parsed(&SCAFFOLD, &item).get("content").is_none());
    let full = with(
        &item,
        json!({ "content": "scheme(\"YourApp\")", "unmet": "Finish native setup" }),
    );
    assert_eq!(parsed(&SCAFFOLD, &full)["content"], "scheme(\"YourApp\")");
}

fn inspect(platform: &str, track: &str, status: &str) -> Value {
    with(
        &base(),
        json!({
            "type": "publish.store.inspect.request", "platform": platform,
            "androidRelease": { "track": track, "releaseStatus": status },
        }),
    )
}

/// TS: accepts supported Android release options
#[test]
fn accepts_android_release_options() {
    assert_eq!(
        parsed(&INSPECT, &inspect("android", "production", "completed"))["androidRelease"],
        json!({ "track": "production", "releaseStatus": "completed" })
    );
}

/// TS: rejects invalid Android release options
#[test]
fn rejects_invalid_android_options() {
    assert_rejects(&INSPECT, &inspect("android", "staged", "draft"));
}

fn assert_android_only<T: Wire>(schema: &Schema<T>, input: &Value) {
    let why = check(schema, input).expect_err("rejected");
    // A ported rule reports its id, not zod's "only valid for Android" message.
    assert!(
        why.contains("store_submission.super_refine.ff0ac59056"),
        "{why}"
    );
}

/// TS: rejects Android release options on iOS
#[test]
fn rejects_android_options_on_ios() {
    assert_android_only(&INSPECT, &inspect("ios", "internal", "draft"));
    let run = with(
        &inspect("ios", "internal", "draft"),
        json!({ "type": "publish.store.release.request", "confirm": true }),
    );
    assert_android_only(&RELEASE, &run);
}

fn action_response(action: &str, message: &str, extra: Value) -> Value {
    let payload = json!({
        "target": "mobile", "actionId": action, "registryVersion": 1, "status": "completed",
        "message": message, "requestId": "a1",
    });
    json!({ "type": "publish.store.action.response", "payload": with(&payload, extra) })
}

/// TS: an action response keeps parsing without the reported value
#[test]
fn action_responses_parse_without_a_value() {
    let response = action_response(
        "android.supply",
        "Upload to Google Play finished.",
        json!({}),
    );
    assert!(parsed(&ACTION, &response)["payload"].get("value").is_none());
}

/// TS: an action response carries the value a reporting action read
#[test]
fn action_responses_carry_a_value() {
    let response = action_response(
        "android.track_version_codes",
        "Read Play track version codes finished.",
        json!({ "value": "[41, 42]" }),
    );
    assert_eq!(parsed(&ACTION, &response)["payload"]["value"], "[41, 42]");
}

/// TS: a reported value is bounded
#[test]
fn a_reported_value_is_bounded() {
    let response = action_response(
        "android.track_version_codes",
        "done",
        json!({ "value": "9".repeat(401) }),
    );
    assert_rejects(&ACTION, &response);
}

fn catalog_entry() -> Value {
    json!({
        "id": "android.supply", "targets": ["mobile"], "group": "Upload",
        "label": "Upload to Google Play", "summary": "Uploads the build to a Play track.",
        "parameters": ["track", "releaseStatus"],
        "requiredParameters": ["track", "releaseStatus"], "risk": "irreversible",
    })
}

/// TS: a catalog entry keeps parsing without host readiness
#[test]
fn catalog_entries_parse_without_readiness() {
    assert!(parsed(&CATALOG_ENTRY, &catalog_entry())
        .get("unmet")
        .is_none());
}

/// TS: a catalog entry names what the project still needs
#[test]
fn catalog_entries_name_what_is_missing() {
    let unmet = "No signed Android bundle is in this project yet.";
    let entry = with(&catalog_entry(), json!({ "unmet": unmet }));
    assert_eq!(parsed(&CATALOG_ENTRY, &entry)["unmet"], unmet);
}
