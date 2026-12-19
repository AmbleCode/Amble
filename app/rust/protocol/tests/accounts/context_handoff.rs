use amble_protocol::generated::messages::{
    MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA, MUTABLE_DAEMON_CONFIG_SCHEMA,
    SESSION_INBOUND_MESSAGE_SCHEMA,
};
use serde_json::{json, Value};

use crate::{accepts, rejects, with, without};

fn old() -> Value {
    accepts(
        &MUTABLE_DAEMON_CONFIG_SCHEMA,
        json!({ "mcp": { "injectIntoAgents": false } }),
    )
}

fn not_booleans() -> [Value; 4] {
    [json!(1), json!("true"), json!(null), json!({})]
}

#[test]
fn field_is_optional_and_rejects_invalid_values() {
    for field in ["autoArchiveFinishedSubagents", "loadOnlyVisibleChats"] {
        assert!(old().get(field).is_none());
        for value in [false, true] {
            assert_eq!(
                accepts(
                    &MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA,
                    json!({ (field): value })
                ),
                json!({ (field): value })
            );
        }
        for value in not_booleans() {
            rejects(
                &MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA,
                json!({ (field): value }),
            );
        }
    }
}

#[test]
fn old_hosts_remain_absence_distinct_new_config_and_patches_are_optional_strict_booleans() {
    let old = old();
    assert!(old.get("autoContextHandoff").is_none());
    for value in [false, true] {
        let config = accepts(
            &MUTABLE_DAEMON_CONFIG_SCHEMA,
            with(&old, json!({ "autoContextHandoff": value })),
        );
        assert_eq!(config["autoContextHandoff"], value);
        assert_eq!(
            accepts(
                &MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA,
                json!({ "autoContextHandoff": value })
            ),
            json!({ "autoContextHandoff": value })
        );
    }
    // TypeScript omits the field from the schema; a host without it sees the same input.
    let newer = with(&old, json!({ "autoContextHandoff": true }));
    let without_field = accepts(
        &MUTABLE_DAEMON_CONFIG_SCHEMA,
        without(&newer, "autoContextHandoff"),
    );
    assert_eq!(without_field.get("relay"), old.get("relay"));
    assert_eq!(
        accepts(
            &MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA,
            json!({ "appendSystemPrompt": "older client" })
        ),
        json!({ "appendSystemPrompt": "older client" })
    );
    for value in not_booleans() {
        rejects(
            &MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA,
            json!({ "autoContextHandoff": value }),
        );
        rejects(
            &MUTABLE_DAEMON_CONFIG_SCHEMA,
            with(&old, json!({ "autoContextHandoff": value })),
        );
    }
}

#[test]
fn uses_the_existing_owner_only_daemon_config_request_no_new_rpc() {
    let request = json!({
        "type": "set_daemon_config_request",
        "requestId": "setting",
        "config": { "autoContextHandoff": true },
    });
    assert_eq!(
        accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, request.clone()),
        request
    );
    rejects(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        with(
            &request,
            json!({ "config": { "autoContextHandoff": "true" } }),
        ),
    );
}
