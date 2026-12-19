//! Hand-written hooks of `src/managed-voice.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::{json, Value};

use crate::generated::managed_voice::MANAGED_VOICE_USAGE_SCHEMA;
use crate::Hook;

fn code_matches_usage(value: &Value) -> bool {
    let code = value["code"].as_str().unwrap_or_default();
    match value.get("usage") {
        Some(Value::Null) => code != "ready" && code != "VOICE_QUOTA_EXHAUSTED",
        Some(usage) => {
            code == if usage["allowed"] == true {
                "ready"
            } else {
                "VOICE_QUOTA_EXHAUSTED"
            }
        }
        None => false,
    }
}

fn allowance_is_consistent(value: &Value) -> bool {
    let remaining = &value["remainingMs"];
    if value["tier"] == "pro" {
        remaining.is_null() && value["allowed"] == true
    } else {
        !remaining.is_null()
            && value["allowed"].as_bool() == remaining.as_f64().map(|ms| ms > 0.0)
    }
}

/// The lease's usage fields are themselves a valid usage.
fn lease_usage_is_valid(value: &Value) -> bool {
    MANAGED_VOICE_USAGE_SCHEMA
        .validate(&json!({
            "tier": value["tier"],
            "remainingMs": value["remainingMs"],
            "resetAt": value["resetAt"],
            "expiresAt": value["expiresAt"],
            "maxAudioMs": value["maxAudioMs"],
            "allowed": value["allowed"],
        }))
        .is_ok()
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("managed_voice.refine.3d304dec83", code_matches_usage),
    Hook::refine("managed_voice.refine.7cf2aae1bb", allowance_is_consistent),
    Hook::refine("managed_voice.refine.afd1d179de", lease_usage_is_valid),
];
