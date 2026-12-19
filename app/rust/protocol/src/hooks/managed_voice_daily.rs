//! Hand-written hooks of `src/managed-voice-daily.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

fn allowed_while_time_remains(value: &Value) -> bool {
    value["allowed"].as_bool() == value["remainingMs"].as_f64().map(|ms| ms > 0.0)
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "managed_voice_daily.refine.2538c66c45",
    allowed_while_time_remains,
)];
