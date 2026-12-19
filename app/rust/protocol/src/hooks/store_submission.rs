//! Hand-written hooks of `src/store-submission.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::code::js::truthy;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::check(
    "store_submission.super_refine.ff0ac59056",
    |value: &mut Value| !(value["platform"] == "ios" && truthy(value.get("androidRelease"))),
)];
