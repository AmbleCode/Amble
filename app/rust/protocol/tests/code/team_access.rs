//! `src/team-access.test.ts`.

use amble_protocol::generated::team_access::{
    TEAM_BAN_LIST_SCHEMA as BAN_LIST, TEAM_BAN_SCHEMA as BAN, TEAM_CREATE_REQUEST_SCHEMA as CREATE,
    TEAM_DELETE_REQUEST_SCHEMA as DELETE, TEAM_INVITATION_SCHEMA as INVITATION,
    TEAM_KICK_REQUEST_SCHEMA as KICK, TEAM_LINK_PAYLOAD_SCHEMA as LINK,
    TEAM_MEMBER_SCHEMA as MEMBER, TEAM_SCHEMA as TEAM, TEAM_UNBAN_REQUEST_SCHEMA as UNBAN,
};
use amble_protocol::logic::code::team_access::{
    is_team_invite_expired, team_invite_expiry_from_now, TEAM_INVITE_EXPIRY_MAX_MS,
};
use serde_json::{json, Value};

use crate::support::*;

fn targets() -> Value {
    json!([{ "workspaceId": "notes", "scriptName": "dev" }])
}

/// A complete, valid `TeamCreateRequest`, so that a rejection is caused by the field under test.
fn valid_create() -> Value {
    json!({
        "name": "Crew", "expiresInMs": 3_600_000, "targets": targets(),
        "streamSourceId": "stream-1",
    })
}

fn with_create(patch: Value) -> Value {
    with(&valid_create(), patch)
}

fn without_source() -> Value {
    with_create(json!({ "streamSourceId": UNDEFINED }))
}

/// TS: team record round-trips through parse and serialize
#[test]
fn team_records_round_trip() {
    let team = json!({
        "id": "team-1", "name": "Field crew", "createdBy": "host",
        "createdAt": 1_700_000_000_000_u64, "inviteExpiresAt": 1_700_086_400_000_u64,
        "targets": targets(),
    });
    let value = parsed(&TEAM, &team);
    assert_eq!(value, team);
    assert_eq!(
        serde_json::from_str::<Value>(&value.to_string()).unwrap(),
        team
    );
}

/// TS: old single-user invitation shape still parses without team fields
#[test]
fn legacy_invitations_are_no_team_invites() {
    let legacy = json!({ "code": "abc123", "offer": { "serverId": "s" } });
    assert_eq!(legacy["code"], "abc123");
    assert_rejects(&INVITATION, &legacy);
    assert_accepts(
        &INVITATION,
        &json!({ "code": "abc", "teamId": "t", "expiresAt": 5 }),
    );
}

/// TS: expiry validation fails closed
#[test]
fn expiry_fails_closed() {
    let expires = 1_700_000_000_000_f64;
    assert!(is_team_invite_expired(expires - 1.0, expires));
    assert!(is_team_invite_expired(expires, expires));
    assert!(!is_team_invite_expired(expires + 1.0, expires));
    assert!(is_team_invite_expired(f64::NAN, expires));
    assert_eq!(
        team_invite_expiry_from_now(3_600_000.0, 1000.0),
        3_601_000.0
    );
}

/// TS: team create request accepts a valid base payload
#[test]
fn accepts_a_valid_create_request() {
    assert_accepts(&CREATE, &valid_create());
}

/// TS: team create request rejects bad names and expiries
#[test]
fn rejects_bad_names_and_expiries() {
    for patch in [
        json!({ "targets": [] }),
        json!({ "name": "  " }),
        json!({ "name": "x".repeat(81) }),
        json!({ "expiresInMs": 0 }),
        json!({ "expiresInMs": -1 }),
        json!({ "expiresInMs": TEAM_INVITE_EXPIRY_MAX_MS + 1 }),
    ] {
        assert_rejects(&CREATE, &with_create(patch));
    }
}

/// TS: team create request requires a bounded, nonempty stream source identifier
#[test]
fn requires_a_bounded_stream_source() {
    assert_rejects(&CREATE, &without_source());
    let source = |id: String| with_create(json!({ "streamSourceId": id }));
    for id in [String::new(), "x".repeat(201)] {
        assert_rejects(&CREATE, &source(id));
    }
    for id in ["s".to_owned(), "x".repeat(200)] {
        assert_accepts(&CREATE, &source(id));
    }
}

/// TS: source-free teams are limited to structurally valid published builds
#[test]
fn source_free_teams_need_published_builds() {
    let target = |script: &str| json!({ "workspaceId": "notes", "scriptName": script });
    let request = with(
        &without_source(),
        json!({ "targets": [target("amble-local-publish:notes-app")] }),
    );
    assert_unchanged(&CREATE, &request);
    let both = json!([target("amble-local-publish:notes-app"), target("dev")]);
    assert_rejects(&CREATE, &with(&request, json!({ "targets": both })));
    for script in [
        "amble-local-publish:",
        "amble-local-publish:../app",
        "other:app",
    ] {
        assert_rejects(
            &CREATE,
            &with(&request, json!({ "targets": [target(script)] })),
        );
    }
    assert_rejects(&CREATE, &with(&request, json!({ "streamSourceId": "" })));
}

/// TS: download choice is explicit and never added to strict legacy team records
#[test]
fn download_choice_is_explicit() {
    assert!(parsed(&CREATE, &valid_create())
        .get("allowBuildDownloads")
        .is_none());
    let downloads = |value: Value| with_create(json!({ "allowBuildDownloads": value }));
    assert_eq!(
        parsed(&CREATE, &downloads(json!(true)))["allowBuildDownloads"],
        true
    );
    for value in [json!(false), json!("true"), json!(1)] {
        assert_rejects(&CREATE, &downloads(value));
    }
    assert_rejects(&CREATE, &with_create(json!({ "filesystemAccess": true })));
    assert_rejects(
        &TEAM,
        &json!({
            "id": "team-1", "name": "Crew", "createdAt": 1, "inviteExpiresAt": 2,
            "targets": targets(), "allowBuildDownloads": true,
        }),
    );
}

/// TS: member and kick/ban operations validate
#[test]
fn member_and_kick_operations_validate() {
    let member = json!({
        "id": "device-1", "label": "Alex phone", "teamId": "team-1", "joinMethod": "team",
        "workspaceId": "notes", "scriptName": "dev",
    });
    assert_unchanged(&MEMBER, &member);
    assert_rejects(&MEMBER, &with(&member, json!({ "joinMethod": "single" })));
    assert_accepts(&KICK, &json!({ "teamId": "t", "deviceId": "d" }));
    assert_rejects(&KICK, &json!({ "teamId": "t" }));
    assert_accepts(
        &LINK,
        &json!({
            "v": 1, "kind": "amble-team-viewer-v1", "code": "c", "teamId": "t", "expiresAt": 7,
        }),
    );
}

/// TS: team bans validate for both scopes and keep optional display hints
#[test]
fn bans_validate_for_both_scopes() {
    let ban = json!({
        "scope": "team", "teamId": "team-1", "publicKey": "key", "deviceId": "device-1",
        "label": "Alex phone",
    });
    assert_unchanged(&BAN, &ban);
    assert_unchanged(&BAN, &json!({ "scope": "host", "publicKey": "key" }));
    assert_rejects(&BAN, &json!({ "scope": "other", "publicKey": "key" }));
    assert_rejects(&BAN, &json!({ "publicKey": "key" }));
    let bans = parsed(&BAN_LIST, &json!({ "bans": [ban] }));
    assert_eq!(bans["bans"].as_array().unwrap().len(), 1);
}

/// TS: unban and delete requests are additive and optional
#[test]
fn unban_and_delete_requests_are_additive() {
    assert_unchanged(&UNBAN, &json!({ "publicKey": "key" }));
    assert_unchanged(&UNBAN, &json!({ "teamId": "team-1", "publicKey": "key" }));
    assert_rejects(&UNBAN, &json!({}));
    assert_unchanged(&DELETE, &json!({ "teamId": "team-1" }));
    assert_rejects(&DELETE, &json!({}));
}
