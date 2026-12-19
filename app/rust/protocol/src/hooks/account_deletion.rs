//! Hand-written hooks of `src/account-deletion.ts`. Ids are listed in `hooks-manifest.json`.

use std::collections::HashSet;

use serde_json::Value;

use crate::logic::accounts::is_parsable_date;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("account_deletion.refine.02cfe0bb95", is_parsable_date),
    Hook::refine("account_deletion.refine.25b1856678", unique_stores),
    Hook::refine("account_deletion.refine.9ba51eab8d", no_control_below_space),
];

fn unique_stores(value: &Value) -> bool {
    value.as_array().is_some_and(|items| {
        let unique: HashSet<_> = items.iter().filter_map(Value::as_str).collect();
        unique.len() == items.len()
    })
}

fn no_control_below_space(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|text| text.chars().all(|c| c >= ' '))
}
