//! Hand-written hooks of `src/owner-route.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::devices::connect::ipv4_octets;
use crate::Hook;

/// A canonical RFC 1918 address.
fn is_private_lan_address(value: &Value) -> bool {
    value.as_str().and_then(ipv4_octets).is_some_and(|o| {
        o[0] == 10 || (o[0] == 172 && (16..=31).contains(&o[1])) || (o[0] == 192 && o[1] == 168)
    })
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "owner_route.refine.a211bb3140",
    is_private_lan_address,
)];
