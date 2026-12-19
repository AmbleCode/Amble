//! Hand-written hooks of `src/image-consent.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;
use url::Url;

use crate::Hook;

fn within_request_bytes(images: &Value) -> bool {
    images.as_array().is_some_and(|images| {
        let total: f64 = images
            .iter()
            .map(|image| image["byteSize"].as_f64().unwrap_or(f64::NAN))
            .sum();
        total <= f64::from(12 * 1024 * 1024)
    })
}

/// An http(s) origin and nothing more.
fn is_web_origin(value: &Value) -> bool {
    let Some(text) = value.as_str() else {
        return false;
    };
    Url::parse(text).is_ok_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.origin().ascii_serialization() == text
            && url.username().is_empty()
            && url.password().is_none()
    })
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("image_consent.refine.43fddbced1", within_request_bytes),
    Hook::refine("image_consent.refine.f53dcadf23", is_web_origin),
];
