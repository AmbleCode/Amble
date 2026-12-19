//! Hand-written hooks of `src/native-artifact-export.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

fn is_plain_file_name(value: &Value) -> bool {
    value.as_str().is_some_and(|name| {
        name.chars().all(|character| {
            character >= ' ' && !matches!(character, '\u{7f}' | '/' | '\\')
        })
    })
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "native_artifact_export.refine.2ab0da6505",
    is_plain_file_name,
)];
