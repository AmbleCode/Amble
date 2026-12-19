use amble_protocol::generated::messages::{
    RECOVERED_DATABASE_NOTICE_SCHEMA, SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
};
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

fn notice() -> Value {
    json!({
        "recoveredAt": "2026-12-06T10:00:00.000Z",
        "quarantinedTo": "/home/person/.amble/paseo.db.corrupt-2026-12-06T10-00-00-000Z",
        "readable": true,
        "restored": 12,
        "unreadable": 1,
        "tables": [{ "name": "agent_message_queue", "restored": 12, "unreadable": 1 }],
    })
}

fn base() -> Value {
    json!({ "status": "server_info", "serverId": "host" })
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn a_host_from_before_the_notice_omits_it_and_still_parses() {
    let parsed = accepts(&SERVER_INFO_STATUS_PAYLOAD_SCHEMA, base());
    assert!(parsed.get("recoveredDatabase").is_none());
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn a_host_that_recovered_its_database_reports_it() {
    let parsed = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        with(&base(), json!({ "recoveredDatabase": notice() })),
    );
    assert_eq!(parsed["recoveredDatabase"], notice());
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn an_unknown_top_level_key_is_accepted_so_an_app_without_this_field_still_parses() {
    let parsed = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        with(&base(), json!({ "aLaterNotice": notice() })),
    );
    assert_eq!(parsed["serverId"], "host");
    assert_eq!(parsed["status"], "server_info");
}

#[test]
fn rejects_each_malformed_notice() {
    let notice = notice();
    let table = notice["tables"][0].clone();
    for (name, value) in [
        ("a negative count", json!({ "restored": -1 })),
        ("a missing path", json!({ "quarantinedTo": "" })),
        ("an unknown key", json!({ "extra": true })),
        ("too many tables", json!({ "tables": vec![table; 33] })),
    ] {
        let bad = with(&notice, value);
        assert!(
            !crate::is_accepted(&RECOVERED_DATABASE_NOTICE_SCHEMA, bad.clone()),
            "{name}"
        );
        rejects(&RECOVERED_DATABASE_NOTICE_SCHEMA, bad);
    }
}
