//! Hand-written hooks of `src/native-browser-lan.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::{json, Value};

use crate::Hook;

fn has_no_control(value: &Value) -> bool {
    value.as_str().is_some_and(|text| {
        text.chars()
            .all(|character| character >= ' ' && character != '\u{7f}')
    })
}

/// Splits `np1.<device>.<window>.<signature>`; the schema's pattern has already matched.
fn split_proof(value: Option<Value>) -> Result<Option<Value>, String> {
    let text = value
        .as_ref()
        .and_then(Value::as_str)
        .ok_or("expected string")?;
    let mut parts = text.split('.').skip(1);
    let device_id = parts.next().unwrap_or_default();
    let window: u64 = parts
        .next()
        .unwrap_or_default()
        .parse()
        .map_err(|_| "expected window number")?;
    let signature = parts.next().unwrap_or_default();
    Ok(Some(
        json!({ "deviceId": device_id, "window": window, "signature": signature }),
    ))
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("native_browser_lan.refine.5e4bee1b00", has_no_control),
    Hook::transform("native_browser_lan.transform.22426b96ac", split_proof),
];
