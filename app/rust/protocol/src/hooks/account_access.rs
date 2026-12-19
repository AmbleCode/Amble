//! Hand-written hooks of `src/account-access.ts`. Ids are listed in `hooks-manifest.json`.

use crate::logic::accounts::is_parsable_date;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "account_access.refine.02cfe0bb95",
    is_parsable_date,
)];
