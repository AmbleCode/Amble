//! Hand-written hooks of `src/local-publish.ts`. Ids are listed in `hooks-manifest.json`.

use crate::hooks_util::has_no_nul;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine("local_publish.refine.f3a97a8d1b", has_no_nul)];
