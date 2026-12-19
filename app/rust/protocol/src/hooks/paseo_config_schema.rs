//! Hand-written hooks of `src/paseo-config-schema.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::accounts::normalize_lifecycle_commands;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine(
        "paseo_config_schema.refine.1fea2c1ba3",
        port_range_is_ordered,
    ),
    Hook::refine("paseo_config_schema.refine.f06e927e5c", has_range_or_script),
    Hook::transform(
        "paseo_config_schema.transform.b7cb60e8d7",
        lifecycle_commands,
    ),
];

fn has_range_or_script(value: &Value) -> bool {
    value.get("range").is_some() || value.get("portScript").is_some()
}

/// An empty range is falsy; anything else must be `start-end` with 1 to 5 digits each.
fn port_range_is_ordered(value: &Value) -> bool {
    let Some(range) = value["range"].as_str().filter(|range| !range.is_empty()) else {
        return true;
    };
    let port = |text: &str| {
        ((1..=5).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_digit()))
            .then(|| text.parse::<u32>().ok())
            .flatten()
    };
    let Some((start, end)) = range.split_once('-') else {
        return false;
    };
    matches!(
        (port(start), port(end)),
        (Some(start), Some(end)) if start >= 1 && end <= 65_535 && start <= end
    )
}

fn lifecycle_commands(commands: Option<Value>) -> Result<Option<Value>, String> {
    Ok(Some(normalize_lifecycle_commands(commands.as_ref()).into()))
}
