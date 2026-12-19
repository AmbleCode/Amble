//! Ports for the devices domain.

use url::Url;

use super::js::decode_uri_component;

/// The four octets of a canonical dotted IPv4 address.
pub fn ipv4_octets(value: &str) -> Option<[u16; 4]> {
    let parts: Vec<&str> = value.split('.').collect();
    let parts: [&str; 4] = parts.try_into().ok()?;
    let mut octets = [0; 4];
    for (octet, part) in octets.iter_mut().zip(parts) {
        let canonical = (1..=3).contains(&part.len())
            && part.bytes().all(|b| b.is_ascii_digit())
            && (part.len() == 1 || !part.starts_with('0'));
        *octet = part.parse().ok().filter(|n| canonical && *n <= 255)?;
    }
    Some(octets)
}

fn has_unsafe_path_character(value: &str) -> bool {
    value
        .chars()
        .any(|c| c <= ' ' || matches!(c, '?' | '#' | '\\'))
}

/// `isPreviewAuthPath`.
pub fn is_preview_auth_path(value: &str) -> bool {
    if !value.starts_with('/')
        || value.starts_with("//")
        || value.encode_utf16().count() > 512
        || has_unsafe_path_character(value)
    {
        return false;
    }
    let Some(decoded) = decode_uri_component(value) else {
        return false;
    };
    if has_unsafe_path_character(&decoded)
        || decoded.starts_with("//")
        || decoded.split('/').any(|part| part == "." || part == "..")
    {
        return false;
    }
    Url::parse("https://preview.invalid")
        .and_then(|base| base.join(value))
        .is_ok_and(|url| url.path() == value)
}

/// `isPreviewAuthOrigin`: a public DNS https origin.
pub fn is_preview_auth_origin(value: &str) -> bool {
    let Ok(url) = Url::parse(value) else {
        return false;
    };
    if url.scheme() != "https"
        || url.origin().ascii_serialization() != value
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return false;
    }
    let host = url.host_str().unwrap_or_default().to_lowercase();
    host.contains('.')
        && !host.bytes().all(|b| b.is_ascii_digit() || b == b'.')
        && !host.contains(':')
        && ![".localhost", ".local", ".internal", ".lan", ".home", ".test"]
            .iter()
            .any(|suffix| host.ends_with(suffix))
        && !host.ends_with('.')
        && host
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
}
