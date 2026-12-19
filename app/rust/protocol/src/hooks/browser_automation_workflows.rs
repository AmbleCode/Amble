//! Hand-written hooks of `src/browser-automation/workflows.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

/// A relative path with no drive, control character, empty, `.` or `..` part.
fn is_safe_relative_path(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        !path.starts_with(['\\', '/'])
            && !path.contains(':')
            && !path.chars().any(|character| u32::from(character) <= 31)
            && !path
                .split(['\\', '/'])
                .any(|part| part == ".." || part == "." || part.is_empty())
    })
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "browser_automation_workflows.refine.5a636dc4f7",
    is_safe_relative_path,
)];
