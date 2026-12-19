//! Hand-written hooks of `src/setup-import.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::code::js::{items, unique};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::check(
    "setup_import.super_refine.3c769fc544",
    |request: &mut Value| within_limits(request),
)];

fn within_limits(request: &Value) -> bool {
    let sizes: Vec<_> = items(&request["files"])
        .iter()
        .map(|file| file["content"].as_str().map_or(0, str::len))
        .collect();
    sizes.iter().all(|size| *size <= 128 * 1024)
        && sizes.iter().sum::<usize>() <= 512 * 1024
        && unique(items(&request["targets"]))
}
