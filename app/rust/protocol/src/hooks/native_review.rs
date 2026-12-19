//! Hand-written hooks of `src/native-review.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

fn is_safe_ref(value: &Value) -> bool {
    value.as_str().is_some_and(|name| {
        !name.contains("..")
            && !name.contains("//")
            && !name.ends_with('/')
            && !name.ends_with(".lock")
    })
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine("native_review.refine.0b7716cc23", is_safe_ref)];
