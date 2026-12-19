//! Hand-written hooks of `src/stream-engine.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

/// A read carries no text; every other operation does.
fn has_text_unless_reading(request: &Value) -> bool {
    (request["operation"] == "read") == request.get("text").is_none()
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "stream_engine.refine.b27a7c110a",
    has_text_unless_reading,
)];
