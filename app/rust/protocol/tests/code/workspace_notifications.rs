//! `src/workspace-notifications.test.ts`.

use amble_protocol::generated::messages::{
    CLIENT_HEARTBEAT_MESSAGE_SCHEMA as HEARTBEAT, REGISTER_PUSH_TOKEN_MESSAGE_SCHEMA as PUSH,
};
use amble_protocol::generated::workspace_notifications::WORKSPACE_NOTIFICATION_MUTES_SCHEMA as MUTES;
use amble_protocol::logic::code::workspace_notifications::is_workspace_notification_muted as muted;
use amble_protocol::{Schema, Wire};
use serde_json::{json, Map, Value};

use crate::support::*;

/// TS: %i minute mute expires at the exact deadline without a cleanup task
#[test]
fn mutes_expire_at_the_deadline() {
    for minutes in [15_u32, 60, 120, 480, 1440] {
        let start = 1_000_000.0;
        let until = start + f64::from(minutes) * 60_000.0;
        let mutes = json!({ "workspace": until });
        let at = |id, now| muted(Some(&mutes), Some(id), now);
        assert!(at("workspace", start));
        assert!(at("workspace", until - 1.0));
        assert!(!at("workspace", until));
        assert!(!at("other", start));
    }
}

/// TS: off is indefinite; absent workspace IDs and legacy preferences remain enabled
#[test]
fn off_is_indefinite() {
    let off = json!({ "workspace": null });
    assert!(muted(
        Some(&off),
        Some("workspace"),
        9_007_199_254_740_991.0
    ));
    assert!(!muted(None, Some("workspace"), 0.0));
    assert!(!muted(Some(&off), None, 0.0));
    assert!(!muted(Some(&json!({})), Some("toString"), 0.0));
}

/// TS: rejects invalid deadline %s
#[test]
fn rejects_invalid_deadlines() {
    // JSON has neither `Infinity` nor `NaN`; a number past every integer stands for the former.
    for value in [
        json!(-1),
        json!(1.5),
        Value::from(f64::MAX),
        json!(9_007_199_254_740_992_u64),
        json!("off"),
        json!({}),
    ] {
        assert_rejects(&MUTES, &json!({ "workspace": value }));
    }
}

/// TS: workspace IDs and map size are bounded
#[test]
fn ids_and_map_size_are_bounded() {
    assert_rejects(&MUTES, &json!({ "": null }));
    assert_rejects(&MUTES, &json!({ "x".repeat(513): null }));
    let mut entries: Map<String, Value> =
        (0..2000).map(|i| (format!("w{i}"), Value::Null)).collect();
    assert_accepts(&MUTES, &Value::Object(entries.clone()));
    entries.insert("extra".to_owned(), Value::Null);
    assert_rejects(&MUTES, &Value::Object(entries));
}

fn keeps_mutes_optional<T: Wire>(schema: &Schema<T>, message: &Value) {
    assert!(parsed(schema, message)
        .get("workspaceNotificationMutes")
        .is_none());
    let muting = |mutes: Value| with(message, json!({ "workspaceNotificationMutes": mutes }));
    let off = json!({ "workspace": null });
    assert_eq!(
        parsed(schema, &muting(off.clone()))["workspaceNotificationMutes"],
        off
    );
    // TypeScript omits the key from the schema to stand for an older reader. To that reader it is
    // an unknown key, which this schema drops the same way.
    let unknown = with(message, json!({ "laterPreference": off }));
    assert_eq!(parsed(schema, &unknown), parsed(schema, message));
    assert_rejects(schema, &muting(json!({ "workspace": -1 })));
}

/// TS: old/new heartbeat and push registration messages keep optional mute compatibility
#[test]
fn messages_keep_mutes_optional() {
    keeps_mutes_optional(
        &HEARTBEAT,
        &json!({
            "type": "client_heartbeat", "deviceType": "mobile", "focusedAgentId": null,
            "lastActivityAt": "2026-10-02T00:00:00.000Z", "appVisible": false,
        }),
    );
    keeps_mutes_optional(
        &PUSH,
        &json!({ "type": "register_push_token", "token": "ExponentPushToken[test]" }),
    );
}
