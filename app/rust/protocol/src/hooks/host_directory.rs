//! Hand-written hooks of `src/host-directory.ts`. Ids are listed in `hooks-manifest.json`.

use std::collections::HashSet;

use serde_json::Value;

use crate::logic::accounts::{is_parsable_date, iso_millis};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("host_directory.refine.02cfe0bb95", is_parsable_date),
    Hook::refine("host_directory.refine.1b4516b20a", status_is_coherent),
    Hook::refine("host_directory.refine.235eb96e2d", local_context_matches),
    Hook::refine("host_directory.refine.45fb9d8759", unique_offers),
    Hook::refine("host_directory.refine.52b6e89e95", context_matches_offer),
    Hook::refine("host_directory.refine.b373d42c10", no_control_characters),
];

fn no_control_characters(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|text| !text.chars().any(|c| c <= '\u{1f}' || c == '\u{7f}'))
}

fn context_matches_offer(value: &Value) -> bool {
    value["context"]["hostId"] == value["offer"]["serverId"]
        && value["context"]["daemonPublicKeyB64"] == value["offer"]["daemonPublicKeyB64"]
}

fn local_context_matches(value: &Value) -> bool {
    let at = |key: &str| value[key].as_str().and_then(iso_millis);
    context_matches_offer(value)
        && matches!(
            (at("expiresAt"), at("proofExpiresAt")),
            (Some(expires), Some(proof)) if expires <= proof
        )
}

fn unique_offers(value: &Value) -> bool {
    value["entries"].as_array().is_some_and(|entries| {
        let unique: HashSet<_> = entries
            .iter()
            .map(|entry| {
                let offer = &entry["offer"];
                (
                    offer["serverId"].as_str(),
                    offer["daemonPublicKeyB64"].as_str(),
                )
            })
            .collect();
        unique.len() == entries.len()
    })
}

fn status_is_coherent(value: &Value) -> bool {
    let phase = value["phase"].as_str().unwrap_or_default();
    let code = match phase {
        "unconfigured" => Some("ACCOUNT_ACCESS_SETUP_REQUIRED"),
        "signed-out" => Some("ACCOUNT_AUTH_REQUIRED"),
        "unavailable" => Some("ACCOUNT_ACCESS_UNAVAILABLE"),
        _ => None,
    };
    let signed_in = !value["userId"].is_null();
    let empty = value["entries"].as_array().is_some_and(Vec::is_empty);
    value["code"].as_str() == code
        && unique_offers(value)
        && (signed_in || empty)
        && (!matches!(phase, "unconfigured" | "signed-out") || (!signed_in && empty))
        && (!matches!(phase, "idle" | "loading" | "available") || signed_in)
}
