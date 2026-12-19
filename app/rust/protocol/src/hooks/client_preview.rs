//! Hand-written hooks of `src/client-preview.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

/// A canonical private or overlay IPv4 address.
fn is_direct_address(value: &Value) -> bool {
    let Some(text) = value.as_str() else {
        return false;
    };
    let parts: Vec<&str> = text.split('.').collect();
    let octet = |part: &&str| {
        let canonical = (1..=3).contains(&part.len())
            && part.bytes().all(|b| b.is_ascii_digit())
            && (part.len() == 1 || !part.starts_with('0'));
        canonical && part.parse::<u16>().is_ok_and(|n| n <= 255)
    };
    if parts.len() != 4 || !parts.iter().all(octet) {
        return false;
    }
    let second: u16 = parts[1].parse().expect("checked octet");
    parts[0] == "10"
        || (parts[0] == "172" && (16..=31).contains(&second))
        || (parts[0] == "192" && parts[1] == "168")
        || (parts[0] == "100" && (64..=127).contains(&second))
}

fn offers_a_route(value: &Value) -> bool {
    value.get("direct").is_some() || value.get("overlay").is_some()
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("client_preview.refine.3b66762fd6", is_direct_address),
    Hook::refine("client_preview.refine.6c7fa13645", offers_a_route),
];
