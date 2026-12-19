//! Hand-written hooks of `src/remote-access.ts`. Ids are listed in `hooks-manifest.json`.

use crate::hooks_util::integer_to_string;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::transform(
    "remote_access.transform.437f55a29f",
    integer_to_string,
)];
