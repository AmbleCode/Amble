//! Hand-written hooks of `src/account-list-sync.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::accounts::{account_list_entry_key, ACCOUNT_LIST_SYNC_MAX_BYTES};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("account_list_sync.refine.b6a76a4bf8", keys_match_entries),
    Hook::refine("account_list_sync.refine.bfbce1a521", at_most_2048_entries),
    Hook::refine("account_list_sync.refine.d62d726854", within_byte_budget),
];

fn keys_match_entries(entries: &Value) -> bool {
    entries.as_object().is_some_and(|map| {
        map.iter()
            .all(|(key, entry)| *key == account_list_entry_key(entry))
    })
}

fn at_most_2048_entries(entries: &Value) -> bool {
    entries.as_object().is_some_and(|map| map.len() <= 2048)
}

/// Compact JSON in UTF-8 bytes; `serde_json` escapes strings as `JSON.stringify` does.
fn within_byte_budget(entries: &Value) -> bool {
    entries.to_string().len() <= ACCOUNT_LIST_SYNC_MAX_BYTES
}
