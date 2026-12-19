use amble_protocol::generated::messages::{
    USAGE_LIST_REPORTS_RESPONSE_MESSAGE_SCHEMA, USAGE_REPORT_SCHEMA, USAGE_REPORT_WIRE_SCHEMA,
    WS_OUTBOUND_MESSAGE_SCHEMA,
};
use amble_protocol::logic::accounts::{normalize_usage_report_wire, to_usage_report_wire};
use serde_json::{json, Value};

use crate::{accepts, assert_matches};

/// The frozen previous-modern report contract: every status requires windows (each with an
/// id, a label and an optional headline flag), and unavailable and error reports have no
/// structured problem.
struct PreviousWindow {
    headline: Option<bool>,
}

fn previous(report: &Value) -> Result<Vec<PreviousWindow>, &'static str> {
    let status = report["status"].as_str().unwrap_or_default();
    if !["available", "unavailable", "error"].contains(&status) {
        return Err("status");
    }
    let windows = report["windows"].as_array().ok_or("windows")?;
    windows
        .iter()
        .map(|window| {
            if !window["id"].is_string() || !window["label"].is_string() {
                return Err("window");
            }
            let headline = match window.get("headline") {
                None => None,
                Some(flag) => Some(flag.as_bool().ok_or("headline")?),
            };
            Ok(PreviousWindow { headline })
        })
        .collect()
}

fn frame(report: &Value) -> Value {
    json!({
        "type": "session",
        "message": {
            "type": "usage.list_reports.response",
            "payload": { "requestId": "usage", "reports": [{
                "id": "claude:work",
                "sourceId": "claude",
                "sourceLabel": "Claude",
                "account": { "label": "Work" },
                "fetchedAt": "2026-10-02T00:00:00.000Z",
                "report": report,
            }] },
        },
    })
}

fn headlines(windows: &[PreviousWindow]) -> Vec<Option<bool>> {
    windows.iter().map(|window| window.headline).collect()
}

#[test]
fn new_client_accepts_and_normalizes_previous_modern_reports() {
    for report in [
        json!({ "status": "available", "windows": [{ "id": "weekly", "label": "Weekly", "headline": true }] }),
        json!({ "status": "unavailable", "windows": [], "error": "Sign in again" }),
        json!({ "status": "error", "windows": [], "error": "Provider unavailable" }),
        json!({ "status": "error", "windows": [] }),
    ] {
        assert!(previous(&report).is_ok());
        accepts(&WS_OUTBOUND_MESSAGE_SCHEMA, frame(&report));
        let parsed = accepts(
            &USAGE_LIST_REPORTS_RESPONSE_MESSAGE_SCHEMA,
            frame(&report)["message"].clone(),
        );
        let normalized = normalize_usage_report_wire(&parsed["payload"]["reports"][0]["report"]);
        accepts(&USAGE_REPORT_SCHEMA, normalized.clone());
        assert_eq!(normalized["status"], report["status"]);
        match normalized["status"].as_str() {
            Some("available") => assert_eq!(normalized["windows"][0]["summary"], true),
            Some("unavailable") => assert_eq!(
                normalized["problem"],
                json!({ "kind": "no_quota", "detail": "Sign in again" })
            ),
            _ => assert_eq!(
                normalized["error"],
                *report.get("error").unwrap_or(&json!(""))
            ),
        }
    }
}

#[test]
fn new_host_emits_prior_client_compatible_reports() {
    for report in [
        json!({ "status": "available", "windows": [{ "id": "weekly", "label": "Weekly", "summary": true }] }),
        json!({ "status": "unavailable", "problem": { "kind": "no_quota", "detail": "No quota" } }),
        json!({ "status": "unavailable", "problem": { "kind": "rejected", "status": 401, "refreshedBy": "claude login" } }),
        json!({ "status": "unavailable", "problem": { "kind": "expired", "expiresAt": "2026-10-01T00:00:00Z" } }),
        json!({ "status": "error", "error": "Provider unavailable" }),
    ] {
        let wire = to_usage_report_wire(&report);
        let windows = previous(&wire).expect("previous clients read it");
        accepts(&WS_OUTBOUND_MESSAGE_SCHEMA, frame(&wire));
        let back = normalize_usage_report_wire(&accepts(&USAGE_REPORT_WIRE_SCHEMA, wire.clone()));
        assert_matches(&back, &report);
        if wire["status"] == "available" {
            assert_eq!(windows[0].headline, Some(true));
        } else {
            assert_eq!(wire["windows"], json!([]));
            assert!(wire["error"].as_str().is_some_and(|e| !e.is_empty()));
        }
    }
}

#[test]
fn not_fetched_is_an_additive_wire_value_that_0_2_3_reports_never_carry() {
    let report = json!({ "status": "not_fetched", "windows": [] });
    let parsed = accepts(&USAGE_REPORT_WIRE_SCHEMA, report.clone());
    accepts(&WS_OUTBOUND_MESSAGE_SCHEMA, frame(&report));
    assert_eq!(
        normalize_usage_report_wire(&parsed),
        json!({ "status": "not_fetched" })
    );
    assert!(previous(&report).is_err());
}

#[test]
fn a_0_2_3_shaped_report_round_trips_unchanged_through_the_new_wire_schema() {
    let report =
        json!({ "status": "available", "windows": [{ "id": "weekly", "label": "Weekly" }] });
    let parsed = accepts(&USAGE_REPORT_WIRE_SCHEMA, report.clone());
    assert_eq!(parsed, report);
    accepts(&WS_OUTBOUND_MESSAGE_SCHEMA, frame(&parsed));
}

#[test]
fn explicit_summary_wins_over_retained_headline_when_reading_older_metadata() {
    let report = normalize_usage_report_wire(&json!({
        "status": "available",
        "windows": [{ "id": "weekly", "label": "Weekly", "summary": false, "headline": true }],
    }));
    assert_eq!(report["status"], "available");
    assert_eq!(report["windows"][0]["summary"], false);
}

#[test]
fn outbound_summary_precedence_gives_previous_clients_the_same_intended_headline() {
    let wire = to_usage_report_wire(&json!({
        "status": "available",
        "windows": [
            { "id": "weekly", "label": "Weekly", "summary": false, "headline": true },
            { "id": "daily", "label": "Daily", "summary": true, "headline": false },
            { "id": "legacy", "label": "Legacy", "headline": true },
        ],
    }));
    let written: Vec<&Value> = wire["windows"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|window| &window["headline"])
        .collect();
    assert_eq!(written, [false, true, true]);
    assert_eq!(
        headlines(&previous(&wire).expect("previous shape")),
        [Some(false), Some(true), Some(true)]
    );
}
