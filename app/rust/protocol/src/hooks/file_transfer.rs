//! Hand-written hooks of `src/file-transfer.ts`. Ids are listed in `hooks-manifest.json`.

use crate::logic::code::js::has_control;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine("file_transfer.refine.03e6afa379", |value| {
    value
        .as_str()
        .is_some_and(|name| !name.contains(['/', '\\']) && !has_control(name))
})];
