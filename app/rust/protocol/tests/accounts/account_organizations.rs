use amble_protocol::generated::account_organizations::*;
use amble_protocol::logic::accounts::organization_failure;
use serde_json::json;

use crate::{accepts, rejects, with};

const ID: &str = "11111111-1111-4111-8111-111111111111";

#[test]
fn accepts_a_service_reply_and_ignores_fields_added_later() {
    let organization = json!({
        "id": ID,
        "name": "Field",
        "role": "owner",
        "revision": 3,
        "seats": { "limit": 3, "used": 2 },
        "billedToMe": true,
        "members": [{ "userId": ID, "name": "Ada", "role": "owner" }],
        // The account service writes timestamps with microseconds and a numeric offset.
        "invites": [{ "id": ID, "email": null, "role": "member", "expiresAt": "2026-12-15T08:00:00.123456+00:00" }],
    });
    let reply = json!({
        "userId": ID,
        "organizations": [{ "id": ID, "name": "Field", "role": "owner" }],
        "organization": with(&organization, json!({ "added": true })),
        "added": true,
    });
    let parsed = accepts(&ORGANIZATION_RESPONSE_SCHEMA, reply);
    assert_eq!(parsed["organization"]["invites"][0]["role"], "member");
    assert!(parsed.get("added").is_none());
}

#[test]
fn never_lets_an_invitation_make_an_owner() {
    let invite = json!({
        "kind": "invite",
        "orgId": ID,
        "revision": 0,
        "inviteId": ID,
        "code": ID,
        "email": null,
    });
    accepts(
        &ORGANIZATION_COMMAND_SCHEMA,
        with(&invite, json!({ "role": "member" })),
    );
    rejects(
        &ORGANIZATION_COMMAND_SCHEMA,
        with(&invite, json!({ "role": "owner" })),
    );
}

#[test]
fn refuses_extra_request_fields() {
    rejects(
        &ORGANIZATION_REQUEST_SCHEMA,
        json!({ "userId": ID, "command": { "kind": "list", "orgId": null, "grant": "desktop" } }),
    );
}

#[test]
fn keeps_only_known_codes_from_a_failure() {
    assert_eq!(organization_failure("ORG_SEATS_FULL"), "ORG_SEATS_FULL");
    assert_eq!(
        organization_failure("relation does not exist"),
        "ORG_UNAVAILABLE"
    );
}
