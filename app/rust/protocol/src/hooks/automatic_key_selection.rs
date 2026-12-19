//! Hand-written hooks of `src/automatic-key-selection.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "automatic_key_selection.refine.2f17c0f9c0",
    at_most_100_sources,
)];

fn at_most_100_sources(value: &Value) -> bool {
    value.as_object().is_some_and(|map| map.len() <= 100)
}
