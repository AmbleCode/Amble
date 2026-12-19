//! `automatic-key-selection.ts`.

use serde_json::{Map, Value};

use crate::generated::automatic_key_selection::AUTOMATIC_KEY_SELECTION_SCHEMA;

pub const AUTOMATIC_KEY_SELECTION_LABEL: &str = "lyre.keys.selection";

/// What a chat's labels say about automatic key switching.
#[derive(Debug, Clone, PartialEq)]
pub enum AutomaticKeySelection {
    /// No metadata: legacy pools apply.
    Missing,
    /// Unreadable metadata: a saved pool is never broadened.
    Invalid,
    /// Service to the key ids it may use.
    Saved(Map<String, Value>),
}

pub fn get_automatic_key_selection(labels: Option<&Map<String, Value>>) -> AutomaticKeySelection {
    let Some(value) = labels.and_then(|labels| labels.get(AUTOMATIC_KEY_SELECTION_LABEL)) else {
        return AutomaticKeySelection::Missing;
    };
    value
        .as_str()
        .filter(|text| text.encode_utf16().count() <= 100_000)
        .and_then(|text| serde_json::from_str::<Value>(text).ok())
        .and_then(|json| AUTOMATIC_KEY_SELECTION_SCHEMA.validate(&json).ok())
        .and_then(|parsed| match parsed {
            Value::Object(map) => Some(AutomaticKeySelection::Saved(map)),
            _ => None,
        })
        .unwrap_or(AutomaticKeySelection::Invalid)
}

/// Membership only narrows the caller's eligible, same-service providers.
pub fn select_automatic_keys<'a, T>(
    keys: &'a [T],
    id: impl Fn(&T) -> &str,
    source: &str,
    selection: &AutomaticKeySelection,
) -> Vec<&'a T> {
    let ids = match selection {
        AutomaticKeySelection::Invalid => return Vec::new(),
        AutomaticKeySelection::Missing => None,
        AutomaticKeySelection::Saved(map) => map.get(source).and_then(Value::as_array),
    };
    keys.iter()
        .filter(|key| ids.is_none_or(|ids| ids.iter().any(|allowed| allowed == id(key))))
        .collect()
}
