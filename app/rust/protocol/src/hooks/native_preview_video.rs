//! Hand-written hooks of `src/native-preview-video.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

fn within_frame_area(value: &Value) -> bool {
    let side = |key| value.get(key).and_then(Value::as_f64).unwrap_or(f64::NAN);
    side("width") * side("height") <= 4_000_000.0
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "native_preview_video.refine.ffcee07d91",
    within_frame_area,
)];
