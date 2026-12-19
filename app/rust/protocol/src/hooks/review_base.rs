//! Hand-written hooks of `src/review-base.ts`. Ids are listed in `hooks-manifest.json`.

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine("review_base.refine.193a99a566", |value| {
    value
        .as_str()
        .is_some_and(|name| name.starts_with("refs/heads/") || name.starts_with("refs/remotes/"))
})];
