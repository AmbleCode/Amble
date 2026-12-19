//! Hand-written hooks of `src/git-replay.ts`. Ids are listed in `hooks-manifest.json`.

use crate::hooks_util::has_no_nul;
use crate::logic::code::js::trim;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("git_replay.refine.35f6d03381", |value| {
        value
            .as_str()
            .is_some_and(|text| !trim(text).is_empty() && !text.contains(['\r', '\n', '\0']))
    }),
    Hook::refine("git_replay.refine.f3a97a8d1b", has_no_nul),
];
