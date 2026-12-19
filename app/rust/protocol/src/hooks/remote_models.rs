//! Hand-written hooks of `src/remote-models.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::devices::js::json_units;
use crate::Hook;

fn within_256_kib(value: &Value) -> bool {
    json_units(value) <= 262_144
}

fn within_512_kib(value: &Value) -> bool {
    json_units(value) <= 524_288
}

fn has_at_most_64_keys(value: &Value) -> bool {
    value.as_object().is_some_and(|fields| fields.len() <= 64)
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("remote_models.refine.274621f546", within_256_kib),
    Hook::refine("remote_models.refine.87a52aeeab", within_512_kib),
    Hook::refine("remote_models.refine.bd6d614c70", has_at_most_64_keys),
];
