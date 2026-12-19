//! Hand-written hooks of `src/paired-devices.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

fn names_a_device(value: &Value) -> bool {
    value.get("owner").is_some() || value.get("preview").is_some()
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "paired_devices.refine.a3c1c0137d",
    names_a_device,
)];
