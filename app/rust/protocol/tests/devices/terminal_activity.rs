//! Counterpart of `terminal-activity.test.ts`.

use amble_protocol::generated::terminal_activity::TERMINAL_ACTIVITY_SCHEMA as ACTIVITY;
use amble_protocol::logic::devices::terminal::derive_terminal_activity_status_bucket;
use serde_json::json;

use crate::client_preview::parsed;

#[test]
fn parses_the_known_activity_states() {
    for state in ["idle", "working", "attention"] {
        let value = parsed(&ACTIVITY, &json!({ "state": state, "changedAt": 1 }));
        assert_eq!(value["state"], state);
    }
}

// Protocol forward-compat: a newer daemon may report a state this client predates.
#[test]
fn degrades_an_unknown_future_state_to_idle_while_keeping_the_rest_of_the_payload() {
    let value = parsed(
        &ACTIVITY,
        &json!({ "state": "compacting", "changedAt": 1_718_000_000_000_u64 }),
    );
    assert_eq!(value["state"], "idle");
    assert_eq!(value["changedAt"].as_f64(), Some(1_718_000_000_000.0));
}

#[test]
fn parses_known_attention_reasons() {
    for reason in ["finished", "needs_input"] {
        let value = parsed(
            &ACTIVITY,
            &json!({ "state": "attention", "attentionReason": reason, "changedAt": 1 }),
        );
        assert_eq!(value["attentionReason"], reason);
    }
}

#[test]
fn maps_terminal_activity_to_workspace_status_buckets() {
    let bucket = derive_terminal_activity_status_bucket;
    assert_eq!(
        bucket(&json!({ "state": "working", "changedAt": 1 })),
        Some("running")
    );
    assert_eq!(
        bucket(&json!({ "state": "idle", "attentionReason": "finished", "changedAt": 1 })),
        Some("attention")
    );
    assert_eq!(
        bucket(&json!({ "state": "idle", "attentionReason": "needs_input", "changedAt": 1 })),
        Some("needs_input")
    );
    assert_eq!(bucket(&json!({ "state": "idle", "changedAt": 1 })), None);
}
