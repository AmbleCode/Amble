//! Hand-written hooks of `src/deployment-target.ts`. Ids are listed in `hooks-manifest.json`.

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "deployment_target.refine.9e8a858d30",
    |value| {
        value
            .as_str()
            .is_some_and(|text| !text.contains(['\r', '\n', '\0']))
    },
)];
