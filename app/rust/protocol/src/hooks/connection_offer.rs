//! Hand-written hooks of `src/connection-offer.ts`. Ids are listed in `hooks-manifest.json`.

use crate::hooks_util::integer_to_string;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::transform(
    "connection_offer.transform.437f55a29f",
    integer_to_string,
)];
