//! `image-consent.ts`: the stable text/context commitment.

use std::cmp::Ordering;

use serde_json::Value;

use super::js_cmp;
use crate::logic::devices::js::stringify;

/// `IMAGE_REVIEW_NOTICE_VERSION`: the spelling a current peer emits.
pub const IMAGE_REVIEW_NOTICE_VERSION: &str = "lyre-image-transfer-1";

/// The array index a JavaScript object would order this key by.
fn array_index(key: &str) -> Option<u32> {
    let canonical = key == "0" || !key.starts_with(['0', '+']);
    key.parse::<u32>()
        .ok()
        .filter(|n| canonical && *n != u32::MAX)
}

fn sorted(value: &Value) -> Value {
    match value {
        Value::Array(items) => items.iter().map(sorted).collect(),
        Value::Object(fields) => {
            let mut entries: Vec<_> = fields.iter().collect();
            // Objects list index keys first, in numeric order, whatever the insertion order.
            entries.sort_by(|(a, _), (b, _)| match (array_index(a), array_index(b)) {
                (Some(a), Some(b)) => a.cmp(&b),
                (Some(_), None) => Ordering::Less,
                (None, Some(_)) => Ordering::Greater,
                (None, None) => js_cmp(a, b),
            });
            Value::Object(
                entries
                    .into_iter()
                    .map(|(key, item)| (key.clone(), sorted(item)))
                    .collect(),
            )
        }
        scalar => scalar.clone(),
    }
}

/// `imageReviewContent`; `Value::Null` attachments stand for none.
pub fn image_review_content(text: &str, attachments: &Value) -> String {
    let attachments = match attachments {
        Value::Null => Value::Array(Vec::new()),
        other => sorted(other),
    };
    stringify(&Value::Array(vec![text.into(), attachments]))
}
