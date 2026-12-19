use amble_protocol::generated::managed_ai_screening::MANAGED_AI_SCREENING_CONSENT_REQUEST_SCHEMA;
use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA, SESSION_OUTBOUND_MESSAGE_SCHEMA,
};
use amble_protocol::logic::accounts::MANAGED_AI_SCREENING_POLICY;
use serde_json::json;

use crate::{accepts, rejects, with};

#[test]
fn server_info_retains_optional_screening_operation_support() {
    for support in [None, Some(false), Some(true)] {
        let features = match support {
            None => json!({}),
            Some(value) => json!({ "managedAiScreeningConsent": value }),
        };
        let message = json!({
            "type": "status",
            "payload": { "status": "server_info", "serverId": "fixture", "features": features },
        });
        let parsed = accepts(&SESSION_OUTBOUND_MESSAGE_SCHEMA, message.clone());
        assert_eq!(parsed, message);
        assert!(!parsed.to_string().contains("accepted"));
    }
}

#[test]
fn self_consent_carries_policy_and_decision_never_caller_or_billing_authority() {
    let message = json!({
        "type": "managed.ai.screening.consent.request",
        "requestId": "fixture",
        "action": "accept",
        "policyVersion": MANAGED_AI_SCREENING_POLICY,
    });
    accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, message.clone());
    let schema = &MANAGED_AI_SCREENING_CONSENT_REQUEST_SCHEMA;
    rejects(schema, with(&message, json!({ "policyVersion": "old" })));
    for field in [
        "principalId",
        "clientId",
        "billingSubject",
        "installationFingerprint",
        "hostId",
    ] {
        rejects(schema, with(&message, json!({ (field): "forged" })));
    }
    accepts(
        &SESSION_OUTBOUND_MESSAGE_SCHEMA,
        json!({
            "type": "managed.ai.screening.consent.response",
            "payload": {
                "requestId": "fixture",
                "state": { "policyVersion": MANAGED_AI_SCREENING_POLICY, "accepted": false },
                "error": null,
            },
        }),
    );
}
