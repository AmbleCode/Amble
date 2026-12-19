//! Hand-written hooks of `src/owner-overlay-offer.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::devices::connect::ipv4_octets;
use crate::Hook;

/// RFC 6598 or RFC 1918.
fn is_overlay_address(value: &Value) -> bool {
    value.as_str().and_then(ipv4_octets).is_some_and(|o| {
        (o[0] == 100 && (64..=127).contains(&o[1]))
            || o[0] == 10
            || (o[0] == 172 && (16..=31).contains(&o[1]))
            || (o[0] == 192 && o[1] == 168)
    })
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "owner_overlay_offer.refine.9a67c43443",
    is_overlay_address,
)];
