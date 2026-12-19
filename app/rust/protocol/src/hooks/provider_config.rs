//! Hand-written hooks of `src/provider-config.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::generated::provider_manifest::AGENT_PROVIDER_SCHEMA;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::check(
        "provider_config.super_refine.143c8cddaf",
        provider_ids_exist,
    ),
    Hook::check(
        "provider_config.super_refine.f361b78259",
        overrides_are_valid,
    ),
];

fn provider_ids_exist(providers: &mut Value) -> bool {
    providers.as_object().is_some_and(|map| {
        map.keys().all(|id| {
            AGENT_PROVIDER_SCHEMA
                .validate(&Value::from(id.as_str()))
                .is_ok()
        })
    })
}

const BUILTIN_PROVIDER_IDS: [&str; 8] = [
    "claude",
    "codex",
    "copilot",
    "opencode",
    "pi",
    "omp",
    "amble-ai",
    "omniroute",
];

/// `/^[a-z][a-z0-9-]*$/`
fn is_provider_id(id: &str) -> bool {
    id.starts_with(|c: char| c.is_ascii_lowercase())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn overrides_are_valid(providers: &mut Value) -> bool {
    providers.as_object().is_some_and(|map| {
        map.iter()
            .all(|(id, provider)| override_is_valid(id, provider))
    })
}

fn override_is_valid(id: &str, provider: &Value) -> bool {
    // An empty string is falsy in JavaScript.
    let truthy = |key: &str| provider[key].as_str().filter(|text| !text.is_empty());
    let builtin = BUILTIN_PROVIDER_IDS.contains(&id);
    let extends = truthy("extends");
    if !is_provider_id(id) {
        return false;
    }
    if !builtin && extends.is_some() && truthy("label").is_none() {
        return false;
    }
    if extends.is_some_and(|base| {
        !BUILTIN_PROVIDER_IDS.contains(&base) && base != "acp" && base != "remote"
    }) {
        return false;
    }
    let single = provider.get("remoteModel");
    let grouped = provider.get("remoteModels").and_then(Value::as_array);
    let mut bindings = single.into_iter().chain(grouped.into_iter().flatten());
    let has_binding = single.is_some() || grouped.is_some_and(|list| !list.is_empty());
    if (extends == Some("remote")) != has_binding {
        return false;
    }
    if single.is_some() && grouped.is_some() {
        return false;
    }
    if bindings.any(|binding| {
        binding["provider"]
            .as_str()
            .is_some_and(|name| name.starts_with("remote-"))
    }) {
        return false;
    }
    !(extends == Some("acp") && provider.get("command").is_none())
}
