//! Hand-written hooks of `src/cloud-runtime.ts`. Ids are listed in `hooks-manifest.json`.

use crate::logic::code::js::plain_https;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine("cloud_runtime.refine.52aa19e185", |value| {
    value.as_str().and_then(plain_https).is_some()
})];
