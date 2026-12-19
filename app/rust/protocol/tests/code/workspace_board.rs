//! `src/workspace-board.test.ts`.

use amble_protocol::generated::workspace_board::{
    WORKSPACE_BOARD_ACTION_SCHEMA as ACTION, WORKSPACE_BOARD_LOCAL_TASK_SCHEMA as TASK,
    WORKSPACE_BOARD_SNAPSHOT_SCHEMA as SNAPSHOT,
};
use amble_protocol::logic::code::workspace_board::{
    workspace_board_default_columns, WORKSPACE_BOARD_MAX_CARDS,
};
use serde_json::{json, Value};

use crate::support::*;

fn task() -> Value {
    json!({
        "id": "local-1", "title": "Plan work", "description": "", "columnId": null, "rank": 0,
        "workspaceId": null, "createdAt": "2026-10-24T12:00:00Z",
        "updatedAt": "2026-10-24T12:00:00Z",
    })
}

fn snapshot() -> Value {
    json!({
        "version": 1, "projectId": "project", "revision": "0",
        "columns": workspace_board_default_columns(), "cards": [],
        "updatedAt": "2026-10-24T12:00:00Z",
    })
}

/// TS: reads legacy snapshots without claiming support and accepts opt-in fields
#[test]
fn reads_legacy_snapshots_and_opt_in_fields() {
    assert_unchanged(&SNAPSHOT, &snapshot());
    assert!(parsed(&SNAPSHOT, &snapshot())
        .get("localTasksAvailable")
        .is_none());
    let expanded = with(
        &snapshot(),
        json!({ "localTasksAvailable": true, "localTasks": [task()] }),
    );
    assert_unchanged(&SNAPSHOT, &expanded);
    // TypeScript omits the two new keys from the schema to stand for a strict older reader. To that
    // reader they are unknown keys, which this schema, strict as well, refuses.
    assert_rejects(&SNAPSHOT, &with(&snapshot(), json!({ "laterField": [] })));
    assert_accepts(&SNAPSHOT, &snapshot());
}

/// TS: keeps preexisting actions valid and accepts only explicit true opt-in
#[test]
fn opt_in_must_be_true() {
    let legacy = json!({ "op": "snapshot", "projectId": "project" });
    assert_unchanged(&ACTION, &legacy);
    let opted = |value| with(&legacy, json!({ "includeLocalTasks": value }));
    assert_eq!(parsed(&ACTION, &opted(true))["includeLocalTasks"], true);
    assert_rejects(&ACTION, &opted(false));
}

/// TS: requires revision-guarded bounded create/edit/delete without execution controls
#[test]
fn mutations_are_guarded_and_bounded() {
    let create = json!({
        "op": "createLocalTask", "projectId": "project", "expectedRevision": "0",
        "title": "  New task  ", "columnId": null,
    });
    assert_eq!(parsed(&ACTION, &create)["title"], "New task");
    for changes in [
        json!({ "title": " " }),
        json!({ "title": "x".repeat(201) }),
        json!({ "description": "x".repeat(4001) }),
        json!({ "expectedRevision": UNDEFINED }),
        json!({ "rank": -1 }),
        json!({ "rank": WORKSPACE_BOARD_MAX_CARDS + 1 }),
        json!({ "workspaceId": "workspace" }),
        json!({ "startAgent": true }),
        json!({ "credentials": "secret" }),
    ] {
        assert_rejects(&ACTION, &with(&create, changes));
    }
    let update = json!({
        "op": "updateLocalTask", "projectId": "project", "expectedRevision": "r",
        "taskId": task()["id"], "workspaceId": null, "description": "",
    });
    assert_unchanged(&ACTION, &update);
    assert_rejects(
        &ACTION,
        &with(&update, json!({ "workspaceId": "../other" })),
    );
    let remove = json!({
        "op": "deleteLocalTask", "projectId": "project", "expectedRevision": "r",
        "taskId": task()["id"],
    });
    assert_unchanged(&ACTION, &remove);
    assert_rejects(&ACTION, &with(&remove, json!({ "taskId": "" })));
}

/// TS: bounds persisted and outgoing task records
#[test]
fn bounds_task_records() {
    assert_unchanged(&TASK, &task());
    for changes in [
        json!({ "title": "" }),
        json!({ "description": "x".repeat(4001) }),
        json!({ "rank": 0.5 }),
        json!({ "id": "../id" }),
        json!({ "createdAt": "" }),
        json!({ "unexpected": true }),
    ] {
        assert_rejects(&TASK, &with(&task(), changes));
    }
    let tasks = vec![task(); WORKSPACE_BOARD_MAX_CARDS + 1];
    assert_rejects(
        &SNAPSHOT,
        &with(&snapshot(), json!({ "localTasks": tasks })),
    );
}
