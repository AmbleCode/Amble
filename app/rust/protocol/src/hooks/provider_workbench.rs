//! Hand-written hooks of `src/provider-workbench.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "provider_workbench.refine.264118a5ed",
    is_relative_path,
)];

fn is_relative_path(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        !path.starts_with('/')
            && !path.contains(['\\', ':'])
            && !path.split('/').any(|part| matches!(part, ".." | "." | ""))
            && !path.chars().any(|c| c < ' ' || c == '\u{7f}')
    })
}
