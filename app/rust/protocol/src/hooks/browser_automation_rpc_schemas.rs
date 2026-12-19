//! Hand-written hooks of `src/browser-automation/rpc-schemas.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;
use url::Url;

use crate::Hook;

/// Exactly one of `text` and `url` is a non-empty string.
fn one_of_text_or_url(args: &Value) -> bool {
    let truthy = |key| {
        args.get(key)
            .and_then(Value::as_str)
            .is_some_and(|text| !text.is_empty())
    };
    truthy("text") != truthy("url")
}

fn is_http_url(value: &Value) -> bool {
    value
        .as_str()
        .and_then(|text| Url::parse(text).ok())
        .is_some_and(|url| matches!(url.scheme(), "http" | "https"))
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine(
        "browser_automation_rpc_schemas.refine.64425e0d07",
        one_of_text_or_url,
    ),
    Hook::refine(
        "browser_automation_rpc_schemas.refine.c2c21b429a",
        is_http_url,
    ),
];
