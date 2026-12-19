//! Hand-written hooks of `src/configuration-preflight.ts`. Ids are listed in `hooks-manifest.json`.

use crate::logic::code::js::has_control_or_del;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "configuration_preflight.refine.7b5fe946e1",
    |value| {
        value.as_str().is_some_and(|path| {
            !path.starts_with('/')
                && !path.contains(['\\', ':'])
                && !has_control_or_del(path)
                && path
                    .split('/')
                    .all(|part| !part.is_empty() && part != "." && part != "..")
        })
    },
)];
