//! Hand-written hooks of `src/workspace-notifications.ts`. Ids are listed in `hooks-manifest.json`.

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "workspace_notifications.refine.77cd083e78",
    |value| {
        value
            .as_object()
            .is_some_and(|entries| entries.len() <= 2000)
    },
)];
