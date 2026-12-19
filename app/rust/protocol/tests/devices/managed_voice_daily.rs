//! Counterpart of `managed_voice_daily` tests.

use std::time::{SystemTime, UNIX_EPOCH};

use amble_protocol::generated::managed_voice::MANAGED_VOICE_CAPABILITY_SCHEMA as CAPABILITY;
use amble_protocol::generated::managed_voice_daily::MANAGED_VOICE_DAILY_SCHEMA as DAILY;
use amble_protocol::logic::devices::connect::notifications::{
    is_managed_voice_daily_current, parse_iso_millis,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

/// `new Date(millis).toISOString()`, for instants from the epoch on.
fn iso(millis: i64) -> String {
    let (days, rest) = (millis / 86_400_000, millis % 86_400_000);
    // The civil date from days since the epoch (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z / 146_097;
    let doe = z % 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    let (seconds, ms) = (rest / 1000, rest % 1000);
    let (hour, minute, second) = (seconds / 3600, seconds / 60 % 60, seconds % 60);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{ms:03}Z")
}

fn now() -> i64 {
    let elapsed = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    i64::try_from(elapsed.as_millis()).unwrap()
}

fn daily(overrides: Value) -> Value {
    with(
        &json!({
            "version": 1,
            "tier": "pro",
            "limitMs": 3_600_000,
            "remainingMs": 3_600_000,
            "resetAt": "2026-09-15T00:00:00Z",
            "expiresAt": iso(now() + 90_000),
            "allowed": true,
        }),
        overrides,
    )
}

fn allowance(ms: u64) -> Value {
    daily(json!({ "limitMs": ms, "remainingMs": ms }))
}

#[test]
fn accepts_a_finite_paid_allowance_beyond_the_v1_300_000_ms_bound() {
    parsed(&DAILY, &daily(json!({})));
    parsed(&DAILY, &allowance(18_000_000));
}

#[test]
fn rejects_an_allowance_above_the_paid_ceiling_inconsistent_allowed_or_extra_keys() {
    rejects(&DAILY, &daily(json!({ "limitMs": 18_000_001 })));
    rejects(&DAILY, &daily(json!({ "remainingMs": 0, "allowed": true })));
    rejects(
        &DAILY,
        &daily(json!({ "remainingMs": 1, "allowed": false })),
    );
    rejects(&DAILY, &daily(json!({ "extra": 1 })));
}

#[test]
fn is_current_only_inside_the_service_window() {
    let now = parse_iso_millis("2026-09-14T12:00:00Z").unwrap();
    assert_eq!(iso(now), "2026-09-14T12:00:00.000Z");
    let value = parsed(&DAILY, &daily(json!({ "expiresAt": iso(now + 90_000) })));
    assert!(is_managed_voice_daily_current(&value, now));
    assert!(!is_managed_voice_daily_current(&value, now + 120_000));
}

/// The older parser of the TypeScript test: today's schema with lower `limitMs` and
/// `remainingMs` maxima.
fn old_daily_accepts(value: &Value, old_limit: u64) -> bool {
    DAILY.validate(value).is_ok()
        && ["limitMs", "remainingMs"]
            .iter()
            .all(|key| value[*key].as_u64().is_some_and(|ms| ms <= old_limit))
}

#[test]
fn older_daily_parsers_can_ignore_five_hour_reporting_while_strict_v1_voice_stays_valid() {
    for old_limit in [7_200_000, 14_400_000] {
        let capabilities = json!({
            "ambleVoice": {
                "version": 1,
                "code": "ready",
                "usage": {
                    "tier": "pro",
                    "remainingMs": null,
                    "allowed": true,
                    "maxAudioMs": 120_000,
                    "expiresAt": daily(json!({}))["expiresAt"],
                    "resetAt": daily(json!({}))["resetAt"],
                },
            },
            "ambleVoiceDaily": allowance(18_000_000),
        });
        assert!(!old_daily_accepts(
            &capabilities["ambleVoiceDaily"],
            old_limit
        ));
        parsed(&CAPABILITY, &capabilities["ambleVoice"]);
        parsed(&DAILY, &capabilities["ambleVoiceDaily"]);
        assert!(old_daily_accepts(&allowance(old_limit), old_limit));
    }
}
