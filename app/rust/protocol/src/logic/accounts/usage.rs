//! The usage report compatibility functions of `messages.ts`, over wire objects.

use serde_json::{json, Value};

/// Reads a report from a previous modern host into the internal status union.
pub fn normalize_usage_report_wire(report: &Value) -> Value {
    let error = || report["error"].as_str().unwrap_or_default();
    match report["status"].as_str() {
        Some("not_fetched") => json!({ "status": "not_fetched" }),
        Some("error") => json!({ "status": "error", "error": error() }),
        Some("unavailable") => {
            let problem = report
                .get("problem")
                .cloned()
                .unwrap_or_else(|| json!({ "kind": "no_quota", "detail": error() }));
            json!({ "status": "unavailable", "problem": problem })
        }
        _ => {
            let windows: Vec<Value> = windows(report)
                .map(|mut window| {
                    if window.get("summary").is_none() {
                        if let Some(headline) = window.get("headline").cloned() {
                            window["summary"] = headline;
                        }
                    }
                    window
                })
                .collect();
            let mut normalized = json!({ "status": "available", "windows": windows });
            for key in ["planLabel", "balances", "details"] {
                if let Some(value) = report.get(key) {
                    normalized[key] = value.clone();
                }
            }
            normalized
        }
    }
}

fn windows(report: &Value) -> impl Iterator<Item = Value> + '_ {
    report["windows"].as_array().into_iter().flatten().cloned()
}

fn problem_for_previous_client(problem: &Value) -> String {
    let text = |key: &str| problem[key].as_str().unwrap_or_default();
    if problem["kind"] == "no_quota" {
        return text("detail").to_owned();
    }
    let remedy = match text("refreshedBy") {
        "" => "Sign in again.".to_owned(),
        command => format!("Run {command} to refresh it."),
    };
    if problem["kind"] == "rejected" {
        format!("Login rejected (HTTP {}). {remedy}", problem["status"])
    } else {
        format!("Login expired ({}). {remedy}", text("expiresAt"))
    }
}

/// Keeps previous modern clients readable while sending additive typed problems.
pub fn to_usage_report_wire(report: &Value) -> Value {
    if report["status"] == "not_fetched" {
        return json!({ "status": "not_fetched", "windows": [] });
    }
    let mut wire = report.clone();
    match report["status"].as_str() {
        Some("available") => {
            wire["windows"] = windows(report)
                .map(|mut window| {
                    if let Some(summary) = window.get("summary").cloned() {
                        window["headline"] = summary;
                    }
                    window
                })
                .collect();
        }
        Some("error") => wire["windows"] = json!([]),
        _ => {
            wire["windows"] = json!([]);
            wire["error"] = problem_for_previous_client(&report["problem"]).into();
        }
    }
    wire
}
