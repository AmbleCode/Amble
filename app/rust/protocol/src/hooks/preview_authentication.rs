//! Hand-written hooks of `src/preview-authentication.ts`. Ids are listed in `hooks-manifest.json`.

use std::collections::HashSet;

use serde_json::Value;

use crate::logic::devices::connect::{is_preview_auth_origin, is_preview_auth_path};
use crate::Hook;

/// `PREVIEW_AUTH_TIMEOUT_MS`.
const TIMEOUT_MS: f64 = 180_000.0;

fn has_unique_providers(value: &Value) -> bool {
    value["providers"].as_array().is_some_and(|providers| {
        let ids: HashSet<_> = providers.iter().map(|p| p["id"].as_str()).collect();
        ids.len() == providers.len()
    })
}

fn expires_in_time(value: &Value) -> bool {
    let time = |key| value.get(key).and_then(Value::as_f64).unwrap_or(f64::NAN);
    let (issued, expires) = (time("issuedAt"), time("expiresAt"));
    expires >= issued && expires - issued <= TIMEOUT_MS
}

fn is_origin(value: &Value) -> bool {
    value.as_str().is_some_and(is_preview_auth_origin)
}

fn is_path(value: &Value) -> bool {
    value.as_str().is_some_and(is_preview_auth_path)
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine(
        "preview_authentication.refine.7f06114751",
        has_unique_providers,
    ),
    Hook::refine("preview_authentication.refine.c78b255ea9", expires_in_time),
    Hook::refine("preview_authentication.refine.c8e34547f0", is_origin),
    Hook::refine("preview_authentication.refine.e826c9e2f5", is_path),
];
