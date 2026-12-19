//! `src/deployment-target.test.ts`.

use amble_protocol::generated::deployment_target::{
    DEPLOYMENT_APPLICATION_ACTION_REQUEST_SCHEMA as ACTION,
    DEPLOYMENT_APPLICATION_ACTION_RESPONSE_SCHEMA as ACTION_RESPONSE,
    DEPLOYMENT_APPLICATION_BUILD_SAVE_REQUEST_SCHEMA as BUILD_SAVE,
    DEPLOYMENT_APPLICATION_CREATE_REQUEST_SCHEMA as APP_CREATE,
    DEPLOYMENT_APPLICATION_DELETE_REQUEST_SCHEMA as DELETE,
    DEPLOYMENT_APPLICATION_DOMAINS_RESPONSE_SCHEMA as DOMAINS,
    DEPLOYMENT_APPLICATION_DOMAIN_CHANGE_REQUEST_SCHEMA as DOMAIN_CHANGE,
    DEPLOYMENT_APPLICATION_DOMAIN_CREATE_REQUEST_SCHEMA as DOMAIN_CREATE,
    DEPLOYMENT_APPLICATION_INSPECT_RESPONSE_SCHEMA as APP_INSPECT,
    DEPLOYMENT_APPLICATION_MONITORING_RESPONSE_SCHEMA as MONITORING,
    DEPLOYMENT_APPLICATION_MOUNTS_RESPONSE_SCHEMA as MOUNTS,
    DEPLOYMENT_APPLICATION_QUEUE_RESPONSE_SCHEMA as QUEUE,
    DEPLOYMENT_APPLICATION_RUNTIME_LOGS_REQUEST_SCHEMA as RUNTIME_LOGS,
    DEPLOYMENT_APPLICATION_RUNTIME_LOGS_RESPONSE_SCHEMA as RUNTIME_LOGS_RESPONSE,
    DEPLOYMENT_APPLICATION_SOURCE_SAVE_REQUEST_SCHEMA as SOURCE_SAVE,
    DEPLOYMENT_APPLICATION_VARIABLES_RESPONSE_SCHEMA as VARIABLES,
    DEPLOYMENT_APPLICATION_VARIABLE_SET_REQUEST_SCHEMA as VARIABLE_SET,
    DEPLOYMENT_APPLICATION_VARIABLE_SET_RESPONSE_SCHEMA as VARIABLE_SET_RESPONSE,
    DEPLOYMENT_APPLICATION_VARIABLE_VERIFY_RESPONSE_SCHEMA as VARIABLE_VERIFY,
    DEPLOYMENT_BOOTSTRAP_RESPONSE_SCHEMA as BOOTSTRAP,
    DEPLOYMENT_CONNECT_REQUEST_SCHEMA as CONNECT,
    DEPLOYMENT_CONNECT_RESPONSE_SCHEMA as CONNECT_RESPONSE,
    DEPLOYMENT_DEPLOY_REQUEST_SCHEMA as DEPLOY,
    DEPLOYMENT_DEPLOY_RESPONSE_SCHEMA as DEPLOY_RESPONSE,
    DEPLOYMENT_DIAGNOSTIC_SCHEMA as DIAGNOSTIC, DEPLOYMENT_HISTORY_RESPONSE_SCHEMA as HISTORY,
    DEPLOYMENT_INSPECT_REQUEST_SCHEMA as INSPECT,
    DEPLOYMENT_INSPECT_RESPONSE_SCHEMA as INSPECT_RESPONSE, DEPLOYMENT_LOGS_REQUEST_SCHEMA as LOGS,
    DEPLOYMENT_LOGS_RESPONSE_SCHEMA as LOGS_RESPONSE,
    DEPLOYMENT_OVERVIEW_RESPONSE_SCHEMA as OVERVIEW,
    DEPLOYMENT_PROJECT_CREATE_REQUEST_SCHEMA as PROJECT_CREATE,
    DEPLOYMENT_PROJECT_INVENTORY_REQUEST_SCHEMA as INVENTORY,
    DEPLOYMENT_PROJECT_INVENTORY_RESPONSE_SCHEMA as INVENTORY_RESPONSE,
    DEPLOYMENT_REMOVE_REQUEST_SCHEMA as REMOVE,
    DEPLOYMENT_REMOVE_RESPONSE_SCHEMA as REMOVE_RESPONSE,
    DEPLOYMENT_ROLLBACK_APPLY_REQUEST_SCHEMA as ROLLBACK_APPLY,
    DEPLOYMENT_ROLLBACK_LIST_RESPONSE_SCHEMA as ROLLBACKS,
    DEPLOYMENT_SAVED_TARGETS_REQUEST_SCHEMA as TARGETS,
    DEPLOYMENT_SAVED_TARGETS_RESPONSE_SCHEMA as TARGETS_RESPONSE,
    DEPLOYMENT_SIGN_IN_REQUEST_SCHEMA as SIGN_IN, DEPLOYMENT_SIGN_UP_REQUEST_SCHEMA as SIGN_UP,
};
use serde_json::{json, Value};

use crate::support::*;

fn message(kind: &str, payload: Value) -> Value {
    json!({ "type": kind, "payload": payload })
}

fn connect_request() -> Value {
    json!({
        "type": "deployment.target.connect.request", "requestId": "r1",
        "address": "https://deploy.example.com", "credential": "token",
    })
}

fn deploy_request() -> Value {
    json!({
        "type": "deployment.project.deploy.request", "requestId": "r2",
        "targetId": "dokploy-1", "projectId": "app-123", "ref": "main",
    })
}

fn connected(extra: Value) -> Value {
    with(
        &json!({ "requestId": "r1", "targetId": "t1", "status": "connected" }),
        extra,
    )
}

/// TS: queue and mount responses refuse opaque provider fields
#[test]
fn queue_and_mounts_refuse_opaque_provider_fields() {
    let kind = "deployment.application.queue.read.response";
    let entry = json!({
        "id": "job-1", "state": "active", "queuedAt": null, "startedAt": null, "finishedAt": null,
    });
    let queue = |entry: &Value| {
        message(
            kind,
            connected(json!({ "truncated": false, "entries": [entry] })),
        )
    };
    assert_accepts(&QUEUE, &queue(&entry));
    assert_rejects(
        &QUEUE,
        &queue(&with(&entry, json!({ "data": { "token": "private" } }))),
    );

    let kind = "deployment.application.mounts.list.response";
    let mount = json!({
        "id": "mount-1", "type": "volume", "mountPath": "/data", "volumeName": "app-data",
    });
    let mounts = |mount: &Value| {
        message(
            kind,
            connected(json!({ "truncated": false, "mounts": [mount] })),
        )
    };
    assert_accepts(&MOUNTS, &mounts(&mount));
    assert_rejects(
        &MOUNTS,
        &mounts(&with(&mount, json!({ "hostPath": "/private" }))),
    );
}

/// TS: application actions are scoped, reviewed and credential-free on the response path
#[test]
fn application_actions_are_scoped_and_reviewed() {
    let base = json!({
        "type": "deployment.application.action.request", "requestId": "r1", "targetId": "t1",
        "applicationId": "a1",
    });
    assert_rejects(
        &ACTION,
        &with(&base, json!({ "action": "cancel", "deploymentId": "d1" })),
    );
    assert_rejects(
        &ACTION,
        &with(&base, json!({ "action": "cancel", "consent": true })),
    );
    assert_accepts(
        &ACTION,
        &with(
            &base,
            json!({ "action": "cancel", "deploymentId": "d1", "consent": true }),
        ),
    );
    assert_rejects(
        &ACTION,
        &with(
            &base,
            json!({ "action": "start", "consent": true, "deploymentId": "d1" }),
        ),
    );
    assert_rejects(
        &ACTION_RESPONSE,
        &message(
            "deployment.application.action.response",
            json!({ "requestId": "r1", "targetId": "t1", "outcome": "queued", "credential": "secret" }),
        ),
    );
    assert_accepts(
        &DELETE,
        &json!({
            "type": "deployment.application.delete.request", "requestId": "r1", "targetId": "t1",
            "applicationId": "a1", "confirmName": "Web", "consent": true,
        }),
    );
    assert_rejects(
        &RUNTIME_LOGS,
        &json!({
            "type": "deployment.application.runtime-logs.request", "requestId": "r1",
            "targetId": "t1", "applicationId": "a1", "tail": 201,
        }),
    );
    assert_rejects(
        &RUNTIME_LOGS_RESPONSE,
        &message(
            "deployment.application.runtime-logs.response",
            connected(json!({ "lines": ["ok"], "credential": "secret" })),
        ),
    );
}

/// TS: rollback requests require review and responses reject provider snapshot context
#[test]
fn rollbacks_require_review() {
    let request = json!({
        "type": "deployment.rollback.apply.request", "requestId": "r1", "targetId": "t1",
        "applicationId": "a1", "rollbackId": "rb-1",
    });
    assert_rejects(&ROLLBACK_APPLY, &request);
    assert_accepts(&ROLLBACK_APPLY, &with(&request, json!({ "consent": true })));
    let rollback = json!({ "id": "rb-1", "deploymentId": "d1", "version": 2, "createdAt": null });
    let response = |rollback: &Value| {
        message(
            "deployment.rollback.list.response",
            connected(json!({ "truncated": false, "rollbacks": [rollback] })),
        )
    };
    assert_accepts(&ROLLBACKS, &response(&rollback));
    assert_rejects(
        &ROLLBACKS,
        &response(&with(
            &rollback,
            json!({ "fullContext": { "secret": "hidden" } }),
        )),
    );
}

/// TS: monitoring response carries bounded sample values only
#[test]
fn monitoring_carries_sample_values_only() {
    let sample = json!({ "time": "2026-09-23T12:00:00Z", "value": "12.5%" });
    let response = |sample: &Value| {
        message(
            "deployment.application.monitoring.read.response",
            connected(json!({
                "state": "running", "truncated": false,
                "series": { "cpu": [sample], "memory": [], "network": [], "block": [], "disk": [] },
            })),
        )
    };
    assert_accepts(&MONITORING, &response(&sample));
    assert_rejects(
        &MONITORING,
        &response(&with(&sample, json!({ "secret": "hidden" }))),
    );
}

/// TS: variable writes require review consent and responses cannot carry values
#[test]
fn variable_writes_require_consent() {
    let request = json!({
        "type": "deployment.application.variable.set.request", "requestId": "r1",
        "targetId": "t1", "applicationId": "a1", "scope": "build-secret", "name": "TOKEN",
        "value": "hidden",
    });
    assert_rejects(&VARIABLE_SET, &request);
    let value = parsed(&VARIABLE_SET, &with(&request, json!({ "consent": true })));
    for (key, expected) in request.as_object().unwrap() {
        assert_eq!(&value[key], expected);
    }
    assert_rejects(
        &VARIABLE_SET,
        &with(&request, json!({ "consent": true, "value": "line\nbreak" })),
    );
    assert_rejects(
        &VARIABLE_SET_RESPONSE,
        &message(
            "deployment.application.variable.set.response",
            json!({ "requestId": "r1", "targetId": "t1", "outcome": "saved", "value": "hidden" }),
        ),
    );
    assert_rejects(
        &VARIABLES,
        &message(
            "deployment.application.variables.list.response",
            connected(json!({
                "keys": [{ "scope": "runtime", "name": "TOKEN", "value": "hidden" }],
                "truncated": false,
            })),
        ),
    );
    assert_rejects(
        &VARIABLE_VERIFY,
        &message(
            "deployment.application.variable.verify.response",
            connected(json!({ "matches": true, "value": "hidden" })),
        ),
    );
}

/// TS: domain updates and deletion require explicit consent and bounded scoped IDs
#[test]
fn domain_changes_require_consent() {
    let base = json!({
        "type": "deployment.application.domain.change.request", "requestId": "r1",
        "targetId": "t1", "applicationId": "a1", "domainId": "d1",
    });
    assert_rejects(&DOMAIN_CHANGE, &with(&base, json!({ "action": "delete" })));
    assert_accepts(
        &DOMAIN_CHANGE,
        &with(&base, json!({ "action": "delete", "consent": true })),
    );
    let update = with(
        &base,
        json!({
            "action": "update", "consent": true, "host": "app.example.com", "path": "/",
            "port": 3000, "tls": "keep",
        }),
    );
    assert_accepts(&DOMAIN_CHANGE, &update);
    assert_rejects(&DOMAIN_CHANGE, &with(&update, json!({ "port": 0 })));
}

/// TS: deployment log tail contract bounds requests and responses
#[test]
fn log_tails_are_bounded() {
    let request = json!({
        "type": "deployment.logs.read.request", "requestId": "logs-1", "targetId": "t1",
        "deploymentId": "dep-1", "tail": 200,
    });
    assert_accepts(&LOGS, &request);
    assert_rejects(&LOGS, &with(&request, json!({ "tail": 201 })));
    let response = |line: &str| {
        message(
            "deployment.logs.read.response",
            json!({ "requestId": "logs-1", "targetId": "t1", "status": "connected", "lines": [line] }),
        )
    };
    assert_accepts(&LOGS_RESPONSE, &response("ready"));
    assert_rejects(&LOGS_RESPONSE, &response(&"x".repeat(4001)));
}

/// TS: creation contracts require explicit consent and reject raw provider fields
#[test]
fn creation_requires_consent() {
    let project = json!({
        "type": "deployment.project.create.request", "requestId": "p", "targetId": "t1",
        "name": "Site", "consent": true,
    });
    assert_accepts(&PROJECT_CREATE, &project);
    assert_rejects(
        &PROJECT_CREATE,
        &with(&project, json!({ "consent": false })),
    );
    let application = json!({
        "type": "deployment.application.create.request", "requestId": "a", "targetId": "t1",
        "environmentId": "env-1", "name": "Web", "sourceType": "git", "consent": true,
    });
    assert_accepts(&APP_CREATE, &application);
    assert_rejects(
        &APP_CREATE,
        &with(&application, json!({ "sourceType": "shell" })),
    );
    assert_rejects(
        &APP_CREATE,
        &with(&application, json!({ "credential": "secret" })),
    );
}

/// TS: source configuration only accepts reviewed Git and Docker fields with consent
#[test]
fn source_configuration_accepts_reviewed_fields() {
    let source = json!({ "kind": "git", "url": "https://example.com/repo.git", "branch": "main" });
    let request = json!({
        "type": "deployment.application.source.save.request", "requestId": "s", "targetId": "t1",
        "applicationId": "app-1", "source": source, "consent": true,
    });
    assert_accepts(&SOURCE_SAVE, &request);
    assert_rejects(&SOURCE_SAVE, &with(&request, json!({ "consent": false })));
    assert_rejects(
        &SOURCE_SAVE,
        &with(
            &request,
            json!({ "source": with(&source, json!({ "token": "secret" })) }),
        ),
    );
    assert_rejects(
        &SOURCE_SAVE,
        &with(
            &request,
            json!({ "source": { "kind": "shell", "command": "echo" } }),
        ),
    );
}

/// TS: application inspection rejects raw environment and provider objects
#[test]
fn application_inspection_rejects_raw_environment() {
    let application = json!({
        "id": "a1", "name": "Web", "sourceType": "git", "gitHost": "example.com",
        "gitBranch": "main", "dockerImage": null, "buildType": "nixpacks",
    });
    let response = |application: &Value| {
        message(
            "deployment.application.inspect.response",
            json!({
                "requestId": "i", "targetId": "t1", "status": "connected",
                "application": application,
            }),
        )
    };
    assert_accepts(&APP_INSPECT, &response(&application));
    assert_rejects(
        &APP_INSPECT,
        &response(&with(&application, json!({ "env": "SECRET=value" }))),
    );
}

/// TS: build configuration accepts only reviewed build variants with consent
#[test]
fn build_configuration_accepts_reviewed_variants() {
    let build = json!({ "kind": "static", "directory": "dist", "spa": true });
    let request = json!({
        "type": "deployment.application.build.save.request", "requestId": "b", "targetId": "t1",
        "applicationId": "a1", "build": build, "consent": true,
    });
    assert_accepts(&BUILD_SAVE, &request);
    assert_rejects(&BUILD_SAVE, &with(&request, json!({ "consent": false })));
    assert_rejects(
        &BUILD_SAVE,
        &with(
            &request,
            json!({ "build": with(&build, json!({ "command": "sh" })) }),
        ),
    );
}

/// TS: domain contracts bound inventory and require reviewed creation consent
#[test]
fn domain_creation_requires_consent() {
    let request = json!({
        "type": "deployment.application.domain.create.request", "requestId": "d",
        "targetId": "t1", "applicationId": "a1", "host": "app.example.com", "path": "/",
        "port": 3000, "https": true, "consent": true,
    });
    assert_accepts(&DOMAIN_CREATE, &request);
    assert_rejects(&DOMAIN_CREATE, &with(&request, json!({ "consent": false })));
    assert_rejects(&DOMAIN_CREATE, &with(&request, json!({ "port": 70000 })));
    assert_accepts(
        &DOMAINS,
        &message(
            "deployment.application.domains.list.response",
            json!({
                "requestId": "d", "targetId": "t1", "status": "connected",
                "domains": [{
                    "id": "one", "host": "app.example.com", "path": "/", "port": 3000,
                    "https": true, "enabled": true,
                }],
                "truncated": false,
            }),
        ),
    );
}

/// TS: saved-target and project inventory contracts omit addresses and reject raw provider fields
#[test]
fn inventory_contracts_omit_addresses() {
    let list = json!({ "type": "deployment.targets.list.request", "requestId": "list-1" });
    assert_eq!(parsed(&TARGETS, &list)["requestId"], "list-1");
    assert_rejects(
        &TARGETS_RESPONSE,
        &message(
            "deployment.targets.list.response",
            json!({
                "requestId": "list-1",
                "targets": [{ "id": "t1", "kind": "dokploy", "address": "https://secret.example" }],
            }),
        ),
    );
    let projects = json!({
        "type": "deployment.projects.list.request", "requestId": "project-1", "targetId": "t1",
    });
    assert_eq!(parsed(&INVENTORY, &projects)["targetId"], "t1");
    let response = |projects: Value| {
        message(
            "deployment.projects.list.response",
            json!({
                "requestId": "project-1", "targetId": "t1", "status": "connected",
                "truncated": false, "projects": projects,
            }),
        )
    };
    assert_rejects(
        &INVENTORY_RESPONSE,
        &response(
            json!([{ "id": "p1", "name": "Site", "environments": [], "env": "TOKEN=secret" }]),
        ),
    );
    let with_service = |service: Value| {
        response(json!([{
            "id": "p1", "name": "Site",
            "environments": [{
                "id": "e1", "name": "Production", "applications": [], "services": [service],
            }],
        }]))
    };
    let service = json!({ "kind": "postgres", "id": "db1", "name": null, "status": null });
    assert_accepts(&INVENTORY_RESPONSE, &with_service(service.clone()));
    assert_rejects(
        &INVENTORY_RESPONSE,
        &with_service(with(&service, json!({ "password": "secret" }))),
    );
}

/// TS: history accepts only bounded deployment fields
#[test]
fn history_accepts_bounded_fields() {
    let deployment = json!({ "id": "d1", "status": "done", "createdAt": null });
    let response = |deployment: &Value| {
        message(
            "deployment.history.list.response",
            connected(json!({ "truncated": false, "deployments": [deployment] })),
        )
    };
    assert_accepts(&HISTORY, &response(&deployment));
    assert_rejects(
        &HISTORY,
        &response(&with(&deployment, json!({ "logPath": "/secret" }))),
    );
}

/// TS: overview rejects extra provider data
#[test]
fn overview_rejects_extra_provider_data() {
    let stats = json!({
        "projects": 1, "environments": 1, "applications": 1, "compose": 0, "databases": 0,
        "services": 1, "status": { "running": 1, "error": 0, "idle": 0 },
    });
    let response = |stats: &Value| {
        message(
            "deployment.overview.read.response",
            connected(json!({ "stats": stats })),
        )
    };
    assert_accepts(&OVERVIEW, &response(&stats));
    assert_rejects(
        &OVERVIEW,
        &response(&with(&stats, json!({ "token": "hidden" }))),
    );
}

/// TS: accepts a bounded connect request with optional kind and id
#[test]
fn connect_accepts_optional_kind_and_id() {
    assert_eq!(
        parsed(&CONNECT, &connect_request())["address"],
        "https://deploy.example.com"
    );
    let value = parsed(
        &CONNECT,
        &with(
            &connect_request(),
            json!({ "kind": "dokploy", "targetId": "dokploy-1" }),
        ),
    );
    assert_eq!(value["kind"], "dokploy");
    assert_eq!(value["targetId"], "dokploy-1");
}

/// TS: rejects an unknown field, unknown kind, and an unsafe target id
#[test]
fn connect_rejects_unknown_fields_and_unsafe_ids() {
    for patch in [
        json!({ "extra": true }),
        json!({ "kind": "other" }),
        json!({ "targetId": "../escape" }),
        json!({ "credential": "" }),
    ] {
        assert_rejects(&CONNECT, &with(&connect_request(), patch));
    }
}

/// TS: connect response carries an id and status but never the address or token
#[test]
fn connect_response_never_carries_the_address() {
    let payload = json!({
        "requestId": "r1", "targetId": "dokploy-1", "kind": "dokploy", "status": "connected",
    });
    let kind = "deployment.target.connect.response";
    let value = parsed(&CONNECT_RESPONSE, &message(kind, payload.clone()));
    assert!(value["payload"].get("address").is_none());
    assert!(value["payload"].get("credential").is_none());
    assert_rejects(
        &CONNECT_RESPONSE,
        &message(
            kind,
            with(&payload, json!({ "address": "https://deploy.example.com" })),
        ),
    );
}

/// TS: accepts a bounded deploy request and response
#[test]
fn deploy_request_and_response() {
    let value = parsed(&DEPLOY, &deploy_request());
    assert_eq!(value["targetId"], "dokploy-1");
    assert_eq!(value["projectId"], "app-123");
    let kind = "deployment.project.deploy.response";
    let value = parsed(
        &DEPLOY_RESPONSE,
        &message(
            kind,
            json!({
                "requestId": "r2", "targetId": "dokploy-1", "status": "succeeded",
                "deployId": "dep-9", "url": "https://app.example.com",
                "logs": ["build ok", "deployed"],
            }),
        ),
    );
    assert_eq!(value["payload"]["logs"].as_array().unwrap().len(), 2);
    assert_rejects(
        &DEPLOY_RESPONSE,
        &message(
            kind,
            json!({ "requestId": "r2", "targetId": "dokploy-1", "status": "unknown" }),
        ),
    );
}

/// TS: caps logs and diagnostics and strips unexpected fields
#[test]
fn logs_and_diagnostics_are_capped() {
    assert_rejects(
        &DEPLOY_RESPONSE,
        &message(
            "deployment.project.deploy.response",
            json!({
                "requestId": "r2", "targetId": "dokploy-1", "status": "failed",
                "logs": vec!["line"; 201],
            }),
        ),
    );
    assert_rejects(
        &DIAGNOSTIC,
        &json!({ "code": "DOKPLOY_FAILED", "message": "Failed", "token": "secret" }),
    );
    assert_rejects(&DIAGNOSTIC, &json!({ "code": "", "message": "x" }));
}

/// TS: accepts a bounded inspect request and response with version and capability
#[test]
fn inspect_reports_version_and_capability() {
    let request = json!({
        "type": "deployment.target.inspect.request", "requestId": "r3", "targetId": "dokploy-1",
    });
    assert_eq!(parsed(&INSPECT, &request)["targetId"], "dokploy-1");
    let response = |extra: Value| {
        message(
            "deployment.target.inspect.response",
            with(
                &json!({ "requestId": "r3", "targetId": "dokploy-1", "status": "connected" }),
                extra,
            ),
        )
    };
    let value = parsed(
        &INSPECT_RESPONSE,
        &response(json!({
            "capability": "unsupported", "version": "0.28.1", "missing": ["deployment.readLogs"],
        })),
    );
    assert_eq!(value["payload"]["capability"], "unsupported");
    assert_eq!(value["payload"]["version"], "0.28.1");
    assert_rejects(
        &INSPECT_RESPONSE,
        &response(json!({ "capability": "maybe" })),
    );
    let missing: Vec<String> = (0..21).map(|index| format!("op-{index}")).collect();
    assert_rejects(&INSPECT_RESPONSE, &response(json!({ "missing": missing })));
}

/// TS: accepts only removed or missing for a target removal
#[test]
fn removal_statuses() {
    let request = json!({
        "type": "deployment.target.remove.request", "requestId": "r4", "targetId": "dokploy-1",
    });
    assert_eq!(parsed(&REMOVE, &request)["targetId"], "dokploy-1");
    let response = |status: &str| {
        message(
            "deployment.target.remove.response",
            json!({ "requestId": "r4", "targetId": "dokploy-1", "status": status }),
        )
    };
    assert_eq!(
        parsed(&REMOVE_RESPONSE, &response("removed"))["payload"]["status"],
        "removed"
    );
    assert_rejects(&REMOVE_RESPONSE, &response("failed"));
}

/// TS: accepts a bounded sign-up request and rejects short passwords
#[test]
fn sign_up_rejects_short_passwords() {
    let request = json!({
        "type": "deployment.target.signup.request", "requestId": "r5",
        "address": "https://deploy.example.com", "email": "admin@lyre.test",
        "password": "AmbleTest12345!", "name": "Amble Admin",
    });
    assert_eq!(parsed(&SIGN_UP, &request)["email"], "admin@lyre.test");
    assert_rejects(&SIGN_UP, &with(&request, json!({ "password": "short" })));
    assert_rejects(&SIGN_UP, &with(&request, json!({ "name": "" })));
}

/// TS: accepts a bounded sign-in request and a bootstrap response without the password
#[test]
fn sign_in_and_bootstrap() {
    let request = json!({
        "type": "deployment.target.signin.request", "requestId": "r6",
        "address": "https://deploy.example.com", "email": "admin@lyre.test",
        "password": "AmbleTest12345!",
    });
    assert_eq!(parsed(&SIGN_IN, &request)["email"], "admin@lyre.test");
    let response = |extra: Value| {
        message(
            "deployment.target.bootstrap.response",
            with(
                &json!({ "requestId": "r6", "targetId": "dokploy-1", "kind": "dokploy" }),
                extra,
            ),
        )
    };
    let value = parsed(
        &BOOTSTRAP,
        &response(json!({ "status": "connected", "capability": "verified", "version": "v0.30.7" })),
    );
    assert!(value["payload"].get("password").is_none());
    let uncertain = response(json!({
        "status": "uncertain",
        "diagnostic": { "code": "DOKPLOY_UNCERTAIN", "message": "Check the instance." },
    }));
    assert_eq!(
        parsed(&BOOTSTRAP, &uncertain)["payload"]["status"],
        "uncertain"
    );
    assert_rejects(&BOOTSTRAP, &response(json!({ "status": "saved" })));
}
