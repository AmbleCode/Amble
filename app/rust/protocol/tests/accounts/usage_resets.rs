use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA, SESSION_INBOUND_MESSAGE_SCHEMA,
    SESSION_OUTBOUND_MESSAGE_SCHEMA,
};
use serde_json::json;

use crate::{accepts, rejects, with};

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn keeps_earned_reset_capability_optional_for_previous_hosts() {
    let old = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        json!({ "status": "server_info", "serverId": "old", "features": { "usageSources": true } }),
    );
    assert!(old["features"].get("usageResets").is_none());
    let new = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        json!({ "status": "server_info", "serverId": "new", "features": { "usageResets": true } }),
    );
    assert_eq!(new["features"]["usageResets"], true);
}

#[test]
fn only_accepts_bounded_host_report_identity_and_a_uuid_attempt_key() {
    let input = json!({
        "type": "usage.reset.consume.request",
        "requestId": "r",
        "reportId": "codex:one",
        "idempotencyKey": "00000000-0000-4000-8000-000000000000",
    });
    let untrusted = with(
        &input,
        json!({ "input": { "codexHome": "/untrusted" }, "accessToken": "untrusted" }),
    );
    assert_eq!(accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, untrusted), input);
    rejects(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        with(&input, json!({ "idempotencyKey": "" })),
    );
    rejects(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        with(&input, json!({ "reportId": "x".repeat(257) })),
    );
}

#[test]
fn retains_precise_provider_outcome() {
    for outcome in ["reset", "alreadyRedeemed", "nothingToReset", "noCredit"] {
        let parsed = accepts(
            &SESSION_OUTBOUND_MESSAGE_SCHEMA,
            json!({
                "type": "usage.reset.consume.response",
                "payload": { "requestId": "r", "outcome": outcome },
            }),
        );
        assert_eq!(parsed["payload"]["outcome"], outcome);
    }
}
