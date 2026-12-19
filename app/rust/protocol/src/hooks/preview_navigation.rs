//! Hand-written hooks of `src/preview-navigation.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

fn is_navigable_path(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        path.starts_with('/')
            && !path.starts_with("//")
            && path[1..]
                .chars()
                .all(|c| c > ' ' && c != '\u{7f}' && c != '\\')
    })
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "preview_navigation.refine.47ab8fedbc",
    is_navigable_path,
)];
