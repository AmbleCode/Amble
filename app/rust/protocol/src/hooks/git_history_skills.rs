//! Hand-written hooks of `src/git-history-skills.ts`. Ids are listed in `hooks-manifest.json`.

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "git_history_skills.refine.3daed36af8",
    |value| {
        matches!(
            (value["occurrences"].as_f64(), value["sample"].as_f64()),
            (Some(occurrences), Some(sample)) if occurrences <= sample
        )
    },
)];
