//! Hand-written hooks of `src/host-config.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "host_config.refine.a211bb3140",
    is_private_ipv4,
)];

/// Canonical dotted IPv4 (no leading zeros) inside 10/8, 172.16/12 or 192.168/16.
fn is_private_ipv4(value: &Value) -> bool {
    let Some(text) = value.as_str() else {
        return false;
    };
    let parts: Vec<&str> = text.split('.').collect();
    let canonical = |part: &&str| {
        (1..=3).contains(&part.len())
            && part.bytes().all(|b| b.is_ascii_digit())
            && (*part == "0" || !part.starts_with('0'))
    };
    if parts.len() != 4 || !parts.iter().all(canonical) {
        return false;
    }
    let octets: Vec<u16> = parts.iter().filter_map(|part| part.parse().ok()).collect();
    octets.iter().all(|&part| part <= 255)
        && (octets[0] == 10
            || (octets[0] == 172 && (16..=31).contains(&octets[1]))
            || (octets[0] == 192 && octets[1] == 168))
}
