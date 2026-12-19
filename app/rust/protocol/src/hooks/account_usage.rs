//! Hand-written hooks of `src/account-usage.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine(
        "account_usage.refine.0373c27ca5",
        available_meter_is_complete,
    ),
    Hook::refine(
        "account_usage.refine.4cedfc2ae4",
        report_has_required_meters,
    ),
    Hook::refine("account_usage.refine.77354b9a03", monthly_remote_viewing),
    Hook::refine("account_usage.refine.b736d62550", period_matches_id),
    Hook::refine("account_usage.refine.dd34631ccf", free_remote_viewing),
    Hook::refine("account_usage.refine.ebef681cff", ai_meter_is_a_percentage),
];

fn text<'a>(meter: &'a Value, key: &str) -> &'a str {
    meter[key].as_str().unwrap_or_default()
}

fn available_meter_is_complete(meter: &Value) -> bool {
    if text(meter, "state") != "available" {
        return true;
    }
    let (used, limit, remaining) = (
        meter["used"].as_f64(),
        meter["limit"].as_f64(),
        meter["remaining"].as_f64(),
    );
    used.is_some()
        && limit.is_some_and(|limit| limit > 0.0 && remaining.is_some_and(|r| r <= limit))
        && !meter["resetAt"].is_null()
}

fn ai_meter_is_a_percentage(meter: &Value) -> bool {
    text(meter, "id") != "ai"
        || text(meter, "state") != "available"
        || meter["limit"].as_f64() == Some(100.0)
}

fn period_matches_id(meter: &Value) -> bool {
    let period = match text(meter, "id") {
        "ai" => "paid-term",
        "voice" => "utc-day",
        "relay" | "relay-requests" | "video" | "remote-viewing" => "utc-month",
        _ => return false,
    };
    text(meter, "period") == period
}

fn monthly_remote_viewing(meter: &Value) -> bool {
    text(meter, "id") == "remote-viewing"
        && meter["held"].as_f64() == Some(0.0)
        && text(meter, "state") != "not-included"
}

fn free_remote_viewing(meter: &Value) -> bool {
    monthly_remote_viewing(meter) && meter["limit"].as_f64() == Some(1800.0)
}

fn report_has_required_meters(report: &Value) -> bool {
    report["meters"].as_array().is_some_and(|meters| {
        ["relay", "relay-requests", "video", "voice"]
            .iter()
            .all(|id| meters.iter().any(|meter| text(meter, "id") == *id))
    })
}
