//! Hand-written hooks of `src/workspace-share.ts`. Ids are listed in `hooks-manifest.json`.

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine("workspace_share.custom.1624f97d64", |value| {
    value
        .as_object()
        .is_some_and(|item| item.contains_key("type"))
})];
