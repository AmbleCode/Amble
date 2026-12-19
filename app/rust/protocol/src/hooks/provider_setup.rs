//! Hand-written hooks of `src/provider-setup.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;
use url::Url;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "provider_setup.refine.83cda3eebe",
    is_https_without_credentials,
)];

fn is_https_without_credentials(value: &Value) -> bool {
    value
        .as_str()
        .and_then(|text| Url::parse(text).ok())
        .is_some_and(|url| {
            url.scheme() == "https"
                && url.username().is_empty()
                && url.password().is_none_or(str::is_empty)
        })
}
