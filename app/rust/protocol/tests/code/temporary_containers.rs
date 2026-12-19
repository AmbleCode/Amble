//! `src/temporary-containers.test.ts`.

use amble_protocol::generated::temporary_containers::{
    CONTAINER_ACTION_REQUEST_SCHEMA as ACTION, CONTAINER_ACTION_RESPONSE_SCHEMA as ACTED,
    CONTAINER_TOOL_REQUEST_SCHEMA as TOOL, CONTAINER_TOOL_RESPONSE_SCHEMA as TOOL_RESPONSE,
    TEMPORARY_CONTAINER_CREATE_REQUEST_SCHEMA as CREATE,
    TEMPORARY_CONTAINER_CREATE_RESPONSE_SCHEMA as CREATED,
    TEMPORARY_CONTAINER_LIST_REQUEST_SCHEMA as LIST,
    TEMPORARY_CONTAINER_LIST_RESPONSE_SCHEMA as LISTED,
    TEMPORARY_CONTAINER_REMOVE_REQUEST_SCHEMA as REMOVE,
    TEMPORARY_CONTAINER_REMOVE_RESPONSE_SCHEMA as REMOVED,
};
use serde_json::{json, Value};

use crate::support::*;

fn status() -> Value {
    json!({
        "id": "abc123", "name": "amble-tmp-abc123", "image": "alpine:latest", "state": "running",
        "status": "Up 1 minute", "createdAt": "2026-09-21T09:59:00.000Z",
        "expiresAt": "2026-09-21T11:00:00.000Z",
    })
}

fn listed(runtime: Value, containers: Value) -> Value {
    json!({
        "type": "sandbox.container.list.response",
        "payload": { "requestId": "r1", "runtime": runtime, "containers": containers },
    })
}

/// TS: accepts a bounded list request and response
#[test]
fn accepts_a_bounded_list() {
    assert_accepts(
        &LIST,
        &json!({ "type": "sandbox.container.list.request", "requestId": "r1" }),
    );
    let runtime = json!({ "available": true, "runtime": "podman", "version": "5.0.1" });
    let value = parsed(&LISTED, &listed(runtime, json!([status()])));
    assert_eq!(value["payload"]["containers"].as_array().unwrap().len(), 1);
}

/// TS: accepts the read-only running scope and carries published ports
#[test]
fn accepts_the_running_scope_and_ports() {
    let request = |scope: &str| json!({ "type": "sandbox.container.list.request", "requestId": "r4", "scope": scope });
    assert_eq!(parsed(&LIST, &request("running"))["scope"], "running");
    let runtime = json!({ "available": true, "runtime": "docker", "version": "27.1.1" });
    let published = with(&status(), json!({ "ports": "0.0.0.0:8080->80/tcp" }));
    let value = parsed(&LISTED, &listed(runtime, json!([published])));
    assert_eq!(
        value["payload"]["containers"][0]["ports"],
        "0.0.0.0:8080->80/tcp"
    );
    assert_eq!(parsed(&LIST, &request("all"))["scope"], "all");
}

/// TS: rejects an unknown runtime and an unknown response field
#[test]
fn rejects_unknown_runtimes_and_fields() {
    let containerd = json!({ "available": true, "runtime": "containerd", "version": "2" });
    assert_rejects(&LISTED, &listed(containerd, json!([])));
    let none = json!({ "available": false, "runtime": null, "version": null });
    let mut extra = listed(none, json!([]));
    extra["payload"]["command"] = json!("docker ps");
    assert_rejects(&LISTED, &extra);
}

/// TS: accepts a create request with a ttl and rejects unsafe names or images
#[test]
fn creation_rejects_unsafe_names_and_images() {
    let request = json!({
        "type": "sandbox.container.create.request", "requestId": "r2", "image": "alpine:latest",
        "ttlMinutes": 15,
    });
    let named = with(
        &request,
        json!({ "image": "ghcr.io/example/tool:v1", "name": "lint-job" }),
    );
    assert_eq!(parsed(&CREATE, &named)["ttlMinutes"], 15);
    for patch in [
        json!({ "name": "../escape" }),
        json!({ "image": "alpine:latest; rm -rf /" }),
        json!({ "ttlMinutes": 0 }),
        json!({ "ttlMinutes": 1441 }),
    ] {
        assert_rejects(&CREATE, &with(&request, patch));
    }
}

/// TS: create response carries the created record and no runtime output
#[test]
fn create_response_carries_no_runtime_output() {
    let response =
        |payload: Value| json!({ "type": "sandbox.container.create.response", "payload": payload });
    let payload = json!({ "requestId": "r2", "container": status() });
    let value = parsed(&CREATED, &response(payload.clone()));
    assert_eq!(value["payload"]["container"]["id"], "abc123");
    assert_rejects(
        &CREATED,
        &response(with(&payload, json!({ "stdout": "abc123" }))),
    );
}

/// TS: remove accepts a container id and reports the outcome
#[test]
fn remove_reports_the_outcome() {
    let remove = |id: &str| {
        json!({
            "type": "sandbox.container.remove.request", "requestId": "r3", "containerId": id,
        })
    };
    assert_accepts(&REMOVE, &remove("abc123"));
    let response = json!({
        "type": "sandbox.container.remove.response",
        "payload": { "requestId": "r3", "containerId": "abc123", "removed": true },
    });
    assert_eq!(parsed(&REMOVED, &response)["payload"]["removed"], true);
    assert_rejects(&REMOVE, &remove("abc 123"));
}

/// TS: accepts bounded lifecycle actions
#[test]
fn accepts_bounded_lifecycle_actions() {
    let request = |action: &str| {
        json!({
            "type": "sandbox.container.action.request", "requestId": "r5",
            "containerId": "abc123", "action": action,
        })
    };
    assert_eq!(parsed(&ACTION, &request("restart"))["action"], "restart");
    let response = json!({
        "type": "sandbox.container.action.response",
        "payload": {
            "requestId": "r5", "containerId": "abc123", "action": "restart", "succeeded": true,
        },
    });
    assert_eq!(parsed(&ACTED, &response)["payload"]["succeeded"], true);
    assert_rejects(&ACTION, &request("exec"));
}

/// TS: validates bounded container tool requests and responses
#[test]
fn validates_container_tools() {
    let request = |operation: &str, extra: Value| {
        with(
            &json!({
                "type": "sandbox.container.tool.request", "requestId": "r6",
                "containerId": "abc123", "operation": operation,
            }),
            extra,
        )
    };
    let exec = request("exec", json!({ "command": "printf hello" }));
    assert_eq!(parsed(&TOOL, &exec)["operation"], "exec");
    assert_rejects(
        &TOOL,
        &request("list-files", json!({ "path": "relative/path" })),
    );
    assert_rejects(&TOOL, &request("logs", json!({ "tail": 2001 })));
    let response = json!({
        "type": "sandbox.container.tool.response",
        "payload": {
            "requestId": "r6", "containerId": "abc123", "operation": "exec", "output": "hello",
            "truncated": false,
        },
    });
    assert_eq!(
        parsed(&TOOL_RESPONSE, &response)["payload"]["output"],
        "hello"
    );
}
