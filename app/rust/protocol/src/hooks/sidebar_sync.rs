//! Hand-written hooks of `src/sidebar-sync.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::devices::js::json_bytes;
use crate::Hook;

const RESERVED: [&str; 3] = ["__proto__", "prototype", "constructor"];

fn is_not_reserved(value: &Value) -> bool {
    value.as_str().is_some_and(|key| !RESERVED.contains(&key))
}

fn is_bounded(entries: &mut Value) -> bool {
    entries
        .as_object()
        .is_some_and(|fields| fields.len() <= 2048)
        && json_bytes(entries) <= 256 * 1024
}

/// Refuses reserved keys before the record parser would drop them.
fn reject_reserved_keys(value: Option<Value>) -> Result<Option<Value>, String> {
    let reserved = value
        .as_ref()
        .and_then(Value::as_object)
        .is_some_and(|fields| RESERVED.iter().any(|key| fields.contains_key(*key)));
    if reserved {
        return Err("SIDEBAR_SYNC_INVALID".to_owned());
    }
    Ok(value)
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("sidebar_sync.refine.799e965d5e", is_not_reserved),
    Hook::check("sidebar_sync.super_refine.31c9455c99", is_bounded),
    Hook::transform("sidebar_sync.transform.d48b25cdee", reject_reserved_keys),
];
