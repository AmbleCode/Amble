use amble_protocol::generated::account_teams::*;
use amble_protocol::logic::accounts::people_failure;
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

const ID: &str = "11111111-1111-4111-8111-111111111111";

fn request() -> Value {
    json!({
        "userId": ID,
        "command": {
            "kind": "addTask",
            "teamId": ID,
            "revision": 0,
            "taskId": ID,
            "title": "Review",
            "description": "",
            "criteria": ["Keyboard controls work"],
            "assigneeId": ID,
            "workspace": { "hostId": "host-a", "workspaceId": "workspace-a", "name": "App" },
        },
    })
}

fn with_command(extra: Value) -> Value {
    let request = request();
    let command = with(&request["command"], extra);
    with(&request, json!({ "command": command }))
}

#[test]
fn accepts_an_exact_workspace_labelled_assignment_without_granting_execution() {
    assert_eq!(accepts(&PEOPLE_REQUEST_SCHEMA, request()), request());
    for extra in [
        json!({ "token": "secret" }),
        json!({ "senderId": ID }),
        json!({ "runAgent": true }),
        json!({ "role": "owner" }),
    ] {
        rejects(&PEOPLE_REQUEST_SCHEMA, with_command(extra));
    }
    let workspace = with(
        &request()["command"]["workspace"],
        json!({ "path": "/private" }),
    );
    rejects(
        &PEOPLE_REQUEST_SCHEMA,
        with_command(json!({ "workspace": workspace })),
    );
}

#[test]
fn bounds_names_task_content_membership_and_revision() {
    for extra in [
        json!({ "revision": -1 }),
        json!({ "revision": 2_147_483_648_u64 }),
        json!({ "title": "x".repeat(161) }),
        json!({ "description": "x".repeat(4097) }),
        json!({ "criteria": vec!["check"; 31] }),
    ] {
        rejects(&PEOPLE_REQUEST_SCHEMA, with_command(extra));
    }
    let member = json!({ "userId": ID, "name": "Person" });
    rejects(
        &PEOPLE_RESPONSE_SCHEMA,
        json!({
            "userId": ID,
            "teams": [],
            "invite": null,
            "board": {
                "id": ID,
                "name": "Team",
                "ownerId": ID,
                "revision": 0,
                "tasks": [],
                "members": vec![member; 21],
            },
        }),
    );
    rejects(
        &PEOPLE_RESPONSE_SCHEMA,
        json!({ "userId": ID, "teams": [], "board": null, "invite": null, "accessToken": "secret" }),
    );
}

#[test]
fn projects_errors_to_exact_codes_without_leaking_original_error_data() {
    // The result is a bare code, so no message detail or cause can travel with it.
    assert_eq!(
        people_failure("TEAMS_PEOPLE_DENIED: private backend detail"),
        "TEAMS_PEOPLE_UNAVAILABLE"
    );
    assert_eq!(people_failure("TEAMS_PEOPLE_STALE"), "TEAMS_PEOPLE_STALE");
}
