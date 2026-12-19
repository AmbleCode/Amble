use amble_protocol::generated::account_deletion::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with, without};

#[test]
fn deletion_ipc_cannot_select_another_account_or_expose_a_receipt_capability() {
    let request = json!({ "action": "request", "confirm": true, "policyVersion": "v1" });
    assert_eq!(
        accepts(&ACCOUNT_DELETION_REQUEST_SCHEMA, request.clone()),
        request
    );
    for extra in [
        json!({ "userId": "other-account" }),
        json!({ "receipt": "private-capability" }),
        json!({ "confirm": false }),
    ] {
        rejects(&ACCOUNT_DELETION_REQUEST_SCHEMA, with(&request, extra));
    }
    rejects(
        &ACCOUNT_DELETION_REQUEST_SCHEMA,
        json!({ "action": "process" }),
    );
}

#[test]
fn deletion_review_must_disclose_supported_retention_and_subscription_effects() {
    let policy = json!({
        "version": "v1",
        "stripeDisposition": "cancel-renewal",
        "replayDenial": "permanent-source-digest",
        "billingDays": 30,
        "replayDays": 30,
        "receiptDays": 7,
        "backupNotice": "Backup retention is disclosed here.",
    });
    let review = json!({
        "phase": "review",
        "policy": policy,
        "hostCount": 2,
        "stripeSubscriptions": 1,
        "externalStores": ["google"],
        "billingWaitUntil": "2026-09-12T20:00:00+00:00",
    });
    assert_eq!(
        accepts(&ACCOUNT_DELETION_RESULT_SCHEMA, review.clone()),
        review
    );
    let unheld = with(
        &policy,
        json!({ "billingDays": 0, "replayDays": 0, "receiptDays": 1 }),
    );
    let parsed = accepts(
        &ACCOUNT_DELETION_RESULT_SCHEMA,
        with(&review, json!({ "policy": unheld })),
    );
    assert_eq!(parsed["policy"]["billingDays"], 0);
    assert_eq!(parsed["policy"]["replayDays"], 0);
    assert_eq!(parsed["policy"]["receiptDays"], 1);

    for bad in [
        without(&policy, "replayDenial"),
        with(&policy, json!({ "stripeDisposition": "unchanged" })),
        with(&policy, json!({ "receiptDays": 0 })),
        with(&policy, json!({ "backupNotice": "Unexpected\ncontrol" })),
    ] {
        rejects(
            &ACCOUNT_DELETION_RESULT_SCHEMA,
            with(&review, json!({ "policy": bad })),
        );
    }
    // `billingDays: Infinity` has no wire form: a number that large is not readable JSON.
    assert!(serde_json::from_str::<Value>(r#"{"billingDays":1e999}"#).is_err());
    for extra in [
        json!({ "billingWaitUntil": "sometime" }),
        json!({ "externalStores": ["google", "google"] }),
        json!({ "receipt": "secret" }),
    ] {
        rejects(&ACCOUNT_DELETION_RESULT_SCHEMA, with(&review, extra));
    }
}

#[test]
fn deletion_progress_carries_no_identity_or_secret_and_accepts_only_known_phases() {
    for phase in ["none", "requested", "processing", "completed"] {
        assert_eq!(
            accepts(&ACCOUNT_DELETION_RESULT_SCHEMA, json!({ "phase": phase })),
            json!({ "phase": phase })
        );
    }
    for value in [
        json!({ "phase": "deleted" }),
        json!({ "phase": "completed", "userId": "other" }),
        json!({ "phase": "requested", "receipt": "secret" }),
        json!({ "phase": "processing", "code": "UNTRUSTED_CODE" }),
    ] {
        rejects(&ACCOUNT_DELETION_RESULT_SCHEMA, value);
    }
}
