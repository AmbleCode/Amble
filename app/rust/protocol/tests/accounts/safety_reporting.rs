use amble_protocol::generated::safety_reporting::*;
use amble_protocol::logic::accounts::SAFETY_REPORT_RECIPIENT_ROLE;
use serde_json::{json, Value};

use crate::{accepts, rejects, with, without};

fn submission() -> Value {
    json!({
        "action": "submit",
        "requestId": "f030ed5a-ff4d-4e3e-aa48-3cc5a550e32c",
        "policyVersion": "v1",
        "scope": "response",
        "reason": "privacy",
        "excerpt": "Selected text\nwith a second line.",
        "comment": "",
        "contact": "",
        "consent": true,
    })
}

fn policy(recipient: &str) -> Value {
    json!({
        "version": "v1",
        "recipient": recipient,
        "contact": "support@lyrestudio.net",
        "retentionDays": 30,
        "backupNotice": "Backup retention disclosure.",
    })
}

#[test]
fn reports_require_explicit_consent_bounded_reviewed_text_and_no_authority_fields() {
    let submission = submission();
    let schema = &SAFETY_REPORT_REQUEST_SCHEMA;
    assert_eq!(accepts(schema, submission.clone()), submission);
    rejects(schema, without(&submission, "consent"));
    for extra in [
        json!({ "consent": false }),
        json!({ "excerpt": " ", "comment": "\t" }),
        json!({ "excerpt": "x".repeat(8001) }),
        json!({ "comment": "x".repeat(2001) }),
        json!({ "excerpt": "hidden\u{0}text" }),
        json!({ "comment": "control\u{7f}" }),
        json!({ "contact": "not-an-email" }),
        json!({ "userId": "another-user" }),
        json!({ "accessToken": "secret" }),
        json!({ "conversation": [] }),
        json!({ "requestId": "free-form" }),
        json!({ "scope": "workspace" }),
        json!({ "reason": "unrecognized" }),
    ] {
        rejects(schema, with(&submission, extra));
    }
    let parsed = accepts(
        schema,
        with(
            &submission,
            json!({ "excerpt": "", "comment": "App concern", "scope": "application" }),
        ),
    );
    assert_eq!(parsed["scope"], "application");
}

#[test]
fn an_app_accepts_the_recipient_named_by_a_receiver_from_before_the_role_name() {
    let value = json!({ "phase": "policy", "policy": policy("An earlier recipient") });
    assert_eq!(accepts(&SAFETY_REPORT_RESULT_SCHEMA, value.clone()), value);
}

#[test]
fn report_policy_binds_recipient_and_retention_receipts_contain_no_read_capability() {
    let policy = policy(SAFETY_REPORT_RECIPIENT_ROLE);
    let schema = &SAFETY_REPORT_RESULT_SCHEMA;
    let parsed = accepts(schema, json!({ "phase": "policy", "policy": policy }));
    assert_eq!(parsed["policy"], policy);
    for extra in [
        json!({ "recipient": "" }),
        json!({ "recipient": "   " }),
        json!({ "recipient": "Two\nlines" }),
        json!({ "recipient": "x".repeat(121) }),
        json!({ "retentionDays": 0 }),
        json!({ "backupNotice": "" }),
        json!({ "version": "v1?" }),
    ] {
        rejects(
            schema,
            json!({ "phase": "policy", "policy": with(&policy, extra) }),
        );
    }
    // `retentionDays: Infinity` has no wire form: a number that large is not readable JSON.
    assert!(serde_json::from_str::<Value>(r#"{"retentionDays":1e999}"#).is_err());
    let receipt = json!({
        "phase": "received",
        "receiptId": submission()["requestId"],
        "receivedAt": "2026-09-12T20:00:00+00:00",
    });
    assert_eq!(accepts(schema, receipt.clone()), receipt);
    for extra in [
        json!({ "receivedAt": "sometime" }),
        json!({ "token": "secret" }),
        json!({ "reporterId": "identity" }),
        json!({ "phase": "resolved" }),
    ] {
        rejects(schema, with(&receipt, extra));
    }
}
