//! Hand-written hooks of `src/temporary-containers.ts`. Ids are listed in `hooks-manifest.json`.

use crate::hooks_util::has_no_nul;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("temporary_containers.refine.91948c50de", |value| {
        value.as_str().is_some_and(|path| path.starts_with('/'))
    }),
    Hook::refine("temporary_containers.refine.f3a97a8d1b", has_no_nul),
];
