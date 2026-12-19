//! `src/cloud-workspaces.test.ts`.

use amble_protocol::generated::cloud_checkpoint_session::CLOUD_CHECKPOINT_SESSION_RESULT_SCHEMA as SESSION_RESULT;
use amble_protocol::generated::cloud_runtime::{
    CLOUD_RUNTIME_BOOTSTRAP_SCHEMA as BOOTSTRAP, CLOUD_RUNTIME_HEARTBEAT_SCHEMA as HEARTBEAT,
};
use amble_protocol::generated::cloud_workspace_checkpoints::CLOUD_CHECKPOINT_HOST_REQUEST_SCHEMA as HOST_REQUEST;
use amble_protocol::generated::cloud_workspaces::{
    CLOUD_COMPUTER_SCHEMA as COMPUTER, CLOUD_WORKSPACE_BRIDGE_REQUEST_SCHEMA as BRIDGE,
    CLOUD_WORKSPACE_CREATE_SCHEMA as CREATE,
};
use amble_protocol::logic::code::cloud_workspaces::{
    cloud_workspace_request_route as route, cloud_workspace_response as respond,
};
use serde_json::{json, Value};

use crate::support::*;

fn replies(request: &Value, reply: &Value) -> bool {
    respond(request, reply).is_ok()
}

/// TS: routes the download after a plan ended and accepts only an HTTPS address
#[test]
fn routes_the_export_download() {
    let routes: Vec<_> = ["export-status", "export", "export-cancel"]
        .iter()
        .map(|action| {
            let mut request = json!({ "action": action, "id": "computer-1" });
            if *action != "export-status" {
                request["requestId"] = json!("request-1");
            }
            route(&parsed(&BRIDGE, &request))
        })
        .collect();
    let post = |path: &str| json!({ "method": "POST", "path": path, "body": {}, "requestId": "request-1" });
    assert_eq!(
        routes,
        [
            json!({ "method": "GET", "path": "/v1/cloud-workspaces/computer-1/export" }),
            post("/v1/cloud-workspaces/computer-1/export"),
            post("/v1/cloud-workspaces/computer-1/export/cancel"),
        ]
    );
    let request = json!({ "action": "export-status", "id": "computer-1" });
    let ready = json!({ "eligible": false, "state": "ready" });
    let download = |url: &str| with(&ready, json!({ "downloadUrl": url }));
    assert!(replies(&request, &download("https://control.example/d")));
    assert!(!replies(&request, &download("javascript:alert(1)")));
    // A newer control service may name a new reason.
    assert!(replies(
        &request,
        &json!({ "eligible": false, "state": "none", "reason": "something_new" })
    ));
}

/// TS: routes grants discovery as a read without changing the legacy binding body
#[test]
fn routes_grants_discovery_as_a_read() {
    let request = parsed(&BRIDGE, &json!({ "action": "checkpoint-grants" }));
    assert_eq!(
        route(&request),
        json!({ "method": "GET", "path": "/v1/cloud-workspaces/checkpoint-grants" })
    );
    assert!(replies(&request, &json!({ "grants": [] })));
    assert!(!replies(
        &request,
        &json!({ "grants": [], "token": "private" })
    ));
}

/// TS: bounds grant metadata and refuses nested credentials
#[test]
fn bounds_grant_metadata() {
    let request = json!({ "action": "checkpoint-grants" });
    let grant = json!({
        "grantId": "grant-1", "sourceHostId": "host-1", "localWorkspaceId": "ws-1",
        "localProjectId": "project-1", "cloudComputerId": "cloud-1",
        "createdAt": "2026-11-14T12:00:00Z", "renewedAt": "2026-11-14T12:00:00Z",
        "expiresAt": "2026-12-14T12:00:00Z", "renewAfter": "2026-12-07T12:00:00Z",
        "lastUsedAt": null,
    });
    assert!(replies(&request, &json!({ "grants": [grant] })));
    let private = with(&grant, json!({ "token": "private" }));
    assert!(!replies(&request, &json!({ "grants": [private] })));
    assert!(!replies(&request, &json!({ "grants": vec![grant; 51] })));
}

/// TS: adds an optional automatic sync grant to checkpoint binding without changing the ticket
#[test]
fn binding_takes_an_optional_sync_grant() {
    let input = json!({
        "sourceHostId": "host", "localWorkspaceId": "ws", "localProjectId": "project",
    });
    let request = json!({
        "action": "checkpoint-binding", "id": "cloud", "requestId": "r-1", "input": input,
    });
    let automatic = |value: Value| {
        with(
            &request,
            json!({ "input": with(&input, json!({ "automaticSync": value })) }),
        )
    };
    assert_accepts(&BRIDGE, &request);
    assert_accepts(&BRIDGE, &automatic(json!(true)));
    for value in [json!(false), json!("true")] {
        assert_rejects(&BRIDGE, &automatic(value));
    }
    let request = parsed(&BRIDGE, &request);
    let ticket = json!({ "bindingToken": "t".repeat(43), "expiresAt": "2026-11-07T12:10:00Z" });
    assert!(replies(&request, &ticket));
    let sync = json!({
        "grantId": "grant-1", "expiresAt": "2026-12-07T12:00:00Z",
        "renewAfter": "2026-11-30T12:00:00Z",
    });
    let grant = with(&ticket, json!({ "automaticSync": sync }));
    assert!(replies(&request, &grant));
    let leaking = with(&sync, json!({ "token": "x" }));
    assert!(!replies(
        &request,
        &with(&grant, json!({ "automaticSync": leaking }))
    ));
}

fn target() -> Value {
    json!({ "workspaceId": "workspace-a", "cloudComputerId": "cloud-a" })
}

/// TS: adds automatic project sync actions with a host-only up-to-date report
#[test]
fn adds_automatic_sync_actions() {
    let on = |patch: Value| with(&target(), patch);
    assert_accepts(&HOST_REQUEST, &on(json!({ "action": "sync.status" })));
    for operation in ["enable", "disable", "resume"] {
        assert_accepts(
            &HOST_REQUEST,
            &on(json!({ "action": "sync.control", "input": { "operation": operation } })),
        );
    }
    for input in [
        json!({ "operation": "everything" }),
        json!({ "operation": "enable", "grantId": "g" }),
    ] {
        assert_rejects(
            &HOST_REQUEST,
            &on(json!({ "action": "sync.control", "input": input })),
        );
    }
    let report = json!({
        "state": "over_limit",
        "code": "CLOUD_CHECKPOINT_STORAGE_LIMIT",
        "consent": on(json!({
            "consentId": "c-1", "projectId": "p", "createdAt": "2026-11-07T12:00:00Z",
        })),
        "lastVerifiedSync": null,
        "syncedFiles": 0,
        "syncedBytes": 0,
        "notSynced": {
            "total": 2, "excluded": 0, "secret": 1, "oversized": 1, "blocked": 0,
            "overLimit": 0, "other": 0,
            "entries": [
                { "path": ".env", "reason": "secret" },
                { "path": "assets/video.mp4", "reason": "oversized" },
            ],
        },
        "returnRevision": null,
        "conflicts": [],
    });
    assert_accepts(
        &SESSION_RESULT,
        &json!({ "action": "sync.status", "data": report }),
    );
    assert_rejects(
        &SESSION_RESULT,
        &json!({ "action": "sync.control", "data": with(&report, json!({ "state": "synced" })) }),
    );
}

/// TS: adds scoped latest and safe-return actions without changing existing requests or replies
#[test]
fn adds_latest_and_safe_return_actions() {
    let on = |patch: Value| with(&target(), patch);
    assert_accepts(&HOST_REQUEST, &on(json!({ "action": "latest" })));
    let input = json!({
        "departureRevision": "a".repeat(64), "returnRevision": "b".repeat(64),
    });
    let request = on(json!({ "action": "return.sync", "input": input }));
    assert_accepts(&HOST_REQUEST, &request);
    for extra in [
        json!({ "principalId": "foreign" }),
        json!({ "root": "C:/secret" }),
    ] {
        assert_rejects(&HOST_REQUEST, &with(&request, extra));
    }
    let wrong = with(&input, json!({ "departureRevision": "wrong" }));
    assert_rejects(&HOST_REQUEST, &with(&request, json!({ "input": wrong })));
    assert_accepts(
        &SESSION_RESULT,
        &json!({ "action": "latest", "data": null }),
    );
    let result = json!({
        "status": "partial", "applied": ["src/app.ts"], "conflicts": ["src/local.ts"],
        "failed": [],
    });
    assert_accepts(
        &SESSION_RESULT,
        &json!({ "action": "return.sync", "data": with(&input, json!({ "result": result })) }),
    );
    assert_accepts(&HOST_REQUEST, &on(json!({ "action": "status" })));
    assert_accepts(
        &SESSION_RESULT,
        &json!({
            "action": "status",
            "data": {
                "continuous": {
                    "enabled": false, "intervalMs": null, "paths": [], "lastError": null,
                },
                "lastSuccessfulSync": null,
            },
        }),
    );
}

/// TS: requires explicit cloud processing review and excludes credential-bearing repositories
#[test]
fn creation_needs_review_and_clean_repositories() {
    let create = json!({
        "name": "My app", "projectId": "project-a", "region": "ord", "sizeId": "small",
        "storageGiB": 10, "acknowledgeCloudExecution": true,
    });
    assert_accepts(&CREATE, &create);
    assert_rejects(
        &CREATE,
        &with(&create, json!({ "acknowledgeCloudExecution": false })),
    );
    for url in [
        "http://example.com/repo",
        "https://secret@example.com/repo",
        "https://example.com/repo?token=secret",
    ] {
        assert_rejects(&CREATE, &with(&create, json!({ "repositoryUrl": url })));
    }
}

/// TS: keeps Main destinations fixed and lifecycle revisions mandatory
#[test]
fn destinations_are_fixed_and_revisions_mandatory() {
    assert_rejects(
        &BRIDGE,
        &json!({ "action": "list", "endpoint": "https://attacker.test" }),
    );
    let start = |id: &str, input: Value| json!({ "action": "start", "id": id, "requestId": "one", "input": input });
    assert_rejects(&BRIDGE, &start("cloud-a", json!({})));
    let request = parsed(&BRIDGE, &start("cloud:a", json!({ "expectedRevision": 2 })));
    assert_eq!(
        route(&request),
        json!({
            "method": "POST", "path": "/v1/cloud-workspaces/cloud%3Aa/start", "requestId": "one",
            "body": { "expectedRevision": 2 },
        })
    );
}

/// TS: never takes source checkpoint principal/root from a client
#[test]
fn takes_no_principal_or_root_from_a_client() {
    let request = with(
        &target(),
        json!({ "action": "prepare", "input": { "paths": ["src/app.ts"] } }),
    );
    assert_accepts(&HOST_REQUEST, &request);
    assert_rejects(
        &HOST_REQUEST,
        &with(&request, json!({ "principalId": "owner" })),
    );
    for unsafe_path in [
        "../secret",
        "/secret",
        "C:/secret",
        "src/../secret",
        "src\\secret",
    ] {
        let input = json!({ "paths": [unsafe_path] });
        assert_rejects(&HOST_REQUEST, &with(&request, json!({ "input": input })));
    }
}

fn heartbeat() -> Value {
    json!({
        "sequence": 1, "observedAt": "2026-10-22T12:00:00Z", "hostId": "host-a", "healthy": true,
        "workload": {
            "activeAgents": 0, "activeTerminals": 0, "activeScripts": 0, "activePreviews": 0,
            "lastActivityAt": "2026-10-22T12:00:00Z",
        },
    })
}

const BOOT: &str = "11111111-1111-4111-8111-111111111111";

/// TS: does not accept runtime readiness reports without a valid VM boot identity
#[test]
fn heartbeats_need_a_boot_identity() {
    assert_rejects(&HEARTBEAT, &heartbeat());
    let named = |boot: &str| with(&heartbeat(), json!({ "bootId": boot }));
    assert_rejects(&HEARTBEAT, &named("machine-name"));
    assert_accepts(&HEARTBEAT, &named(BOOT));
}

/// TS: keeps imported checkpoint evidence optional and separate from the transfer receipt
#[test]
fn imported_checkpoint_evidence_is_optional() {
    let computer = json!({
        "id": "cloud-a", "name": "Cloud computer", "projectId": "project-a", "revision": 1,
        "status": "running", "region": "ord", "sizeId": "small", "storageGiB": 10,
        "createdAt": "2026-10-22T00:00:00Z", "updatedAt": "2026-10-22T00:00:00Z",
        "lastActiveAt": null, "activeTasks": 0, "connectionReady": true,
        "lastCheckpoint": { "revision": "a".repeat(64), "syncedAt": "2026-10-22T00:00:00Z" },
    });
    assert_accepts(&COMPUTER, &computer);
    let imported = |at: &str| {
        with(
            &computer,
            json!({ "lastImportedCheckpoint": { "revision": "a".repeat(64), "importedAt": at } }),
        )
    };
    assert_accepts(&COMPUTER, &imported("2026-10-22T00:00:01Z"));
    assert_rejects(&COMPUTER, &imported("soon"));
}

/// TS: accepts optional imported checkpoint evidence with a hash and instant
#[test]
fn heartbeats_take_imported_evidence() {
    let report = with(&heartbeat(), json!({ "bootId": BOOT }));
    assert_accepts(
        &HEARTBEAT,
        &with(
            &report,
            json!({ "importedRevision": "a".repeat(64), "importedAt": "2026-10-22T12:00:01Z" }),
        ),
    );
    assert_rejects(
        &HEARTBEAT,
        &with(&report, json!({ "importedRevision": "short" })),
    );
    assert_rejects(
        &HEARTBEAT,
        &with(&report, json!({ "importedAt": "not-a-time" })),
    );
}

/// TS: requires explicit new-work policy even when no run deadline is configured
#[test]
fn bootstrap_needs_an_explicit_new_work_policy() {
    let bootstrap = |limits: Value| {
        json!({
            "computerId": "cloud-a", "projectId": "project-a", "name": "My cloud computer",
            "limits": limits,
        })
    };
    assert_rejects(&BOOTSTRAP, &bootstrap(json!({ "runDeadlineAt": null })));
    let explicit = bootstrap(json!({ "runDeadlineAt": null, "newWorkAllowed": false }));
    assert_eq!(
        parsed(&BOOTSTRAP, &explicit)["limits"]["newWorkAllowed"],
        false
    );
}
