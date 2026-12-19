//! Hand-written hooks of `src/provider-session-rpc.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "provider_session_rpc.refine.fa4ef6f10c",
    is_trimmed_without_controls,
)];

/// `value.trim() === value` with JavaScript's whitespace set, and no C0 or DEL.
fn is_trimmed_without_controls(value: &Value) -> bool {
    value.as_str().is_some_and(|text| {
        crate::logic::accounts::js_trim(text) == text
            && text.chars().all(|c| c >= ' ' && c != '\u{7f}')
    })
}
