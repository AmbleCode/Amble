//! JavaScript behaviour the code-domain hooks and logic share.

use std::collections::HashSet;

use serde_json::Value;
use url::Url;

/// `Array.from(value).some((c) => c.charCodeAt(0) < 32)`.
pub(crate) fn has_control(value: &str) -> bool {
    value.chars().any(|c| c < ' ')
}

/// As [`has_control`], also refusing DEL.
pub(crate) fn has_control_or_del(value: &str) -> bool {
    value.chars().any(|c| c < ' ' || c == '\u{7f}')
}

/// JavaScript's `\s` and the set `trim` removes.
pub(crate) fn is_space(c: char) -> bool {
    c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}')
}

pub(crate) fn trim(value: &str) -> &str {
    value.trim_matches(is_space)
}

/// JavaScript truthiness of a property that may be missing.
pub(crate) fn truthy(value: Option<&Value>) -> bool {
    match value {
        None | Some(Value::Null) => false,
        Some(Value::Bool(flag)) => *flag,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|n| n != 0.0),
        Some(Value::String(text)) => !text.is_empty(),
        Some(_) => true,
    }
}

/// `new Set(values).size === values.length`. Objects are never the same value twice.
pub(crate) fn unique<'a>(values: impl IntoIterator<Item = &'a Value>) -> bool {
    let mut seen = HashSet::new();
    values.into_iter().all(|value| match value {
        Value::Array(_) | Value::Object(_) => true,
        // Adding zero folds `-0` into `0`, which a JavaScript set does not tell apart.
        Value::Number(n) => seen.insert(format!("n{}", n.as_f64().unwrap_or_default() + 0.0)),
        other => seen.insert(other.to_string()),
    })
}

/// The elements of a JSON array, or none.
pub(crate) fn items(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

/// Whether `rows.map((row) => row[key])` holds no value twice.
pub(crate) fn unique_by(rows: &Value, key: &str) -> bool {
    unique(items(rows).iter().map(|row| &row[key]))
}

/// `url.username || url.password`.
pub(crate) fn has_credentials(url: &Url) -> bool {
    !url.username().is_empty() || url.password().is_some_and(|password| !password.is_empty())
}

/// `url.search || url.hash`.
pub(crate) fn has_query_or_fragment(url: &Url) -> bool {
    url.query().is_some_and(|query| !query.is_empty())
        || url.fragment().is_some_and(|fragment| !fragment.is_empty())
}

/// An `https:` URL without user, password, query or fragment.
pub(crate) fn plain_https(value: &str) -> Option<Url> {
    Url::parse(value).ok().filter(|url| {
        url.scheme() == "https" && !has_credentials(url) && !has_query_or_fragment(url)
    })
}

/// JavaScript's `encodeURIComponent`.
pub(crate) fn encode_uri_component(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// JavaScript's `decodeURIComponent`; `None` where it throws.
pub(crate) fn decode_uri_component(value: &str) -> Option<String> {
    let mut bytes = value.bytes();
    let mut out = Vec::with_capacity(value.len());
    while let Some(byte) = bytes.next() {
        if byte != b'%' {
            out.push(byte);
            continue;
        }
        let mut hex = || char::from(bytes.next()?).to_digit(16);
        let (high, low) = (hex()?, hex()?);
        out.push((high * 16 + low) as u8);
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn matches_javascript_edges() {
        assert_eq!(trim("\u{feff} a\u{85} "), "a\u{85}");
        assert!(!unique(json!([1, 1.0]).as_array().unwrap()));
        assert!(!unique(json!([0, -0.0]).as_array().unwrap()));
        assert!(unique(json!([1, "1", null, {}, {}]).as_array().unwrap()));
        assert!(plain_https("https://example.com/?#").is_some());
        assert!(plain_https("https://u@example.com").is_none());
    }
}
