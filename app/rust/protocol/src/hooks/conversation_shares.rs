//! Hand-written hooks of `src/conversation-shares.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;
use url::Url;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("conversation_shares.refine.045a6f9615", is_share_url),
    Hook::refine(
        "conversation_shares.refine.69d846c49a",
        url_names_the_record,
    ),
];

fn is_share_url(value: &Value) -> bool {
    let Some(url) = value.as_str().and_then(|text| Url::parse(text).ok()) else {
        return false;
    };
    let share_id = url.path().strip_prefix("/share/");
    url.scheme() == "https"
        && matches!(
            url.host_str(),
            Some("app.amblecode.com" | "app.lyrestudio.net")
        )
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none_or(str::is_empty)
        && url.query().is_none_or(str::is_empty)
        && share_id.is_some_and(|id| {
            id.len() == 32 && id.bytes().all(|b| matches!(b, b'a'..=b'f' | b'0'..=b'9'))
        })
        && url.fragment().is_some_and(|key| {
            key.len() == 43
                && key
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        })
}

fn url_names_the_record(value: &Value) -> bool {
    let url = value["url"].as_str().and_then(|text| Url::parse(text).ok());
    match (url, value["id"].as_str()) {
        (Some(url), Some(id)) => url.path() == format!("/share/{id}"),
        _ => false,
    }
}
