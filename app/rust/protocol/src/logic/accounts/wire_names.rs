//! `lyre-wire-names.ts`: protocol literals accepted in both the `lyre-*` and `amble-*`
//! spellings, plus the signed labels and records that follow them.

use serde_json::{json, Value};

use crate::generated::owner_route::AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA;

pub const OWNER_LAN_EMIT: &str = "lyre-owner-lan-v1";
pub const OWNER_NEARBY_EMIT: &str = "lyre-owner-nearby-v1";
pub const STUDIO_LOCAL_PROOF_EMIT: &str = "lyre-studio-local-v1";
pub const PROJECT_BRIEF_OWNER_EMIT: &str = "lyre-project-brief";
pub const IMAGE_REVIEW_NOTICE_VERSION: &str = "lyre-image-transfer-1";
pub const MANAGED_AI_SCREENING_POLICY: &str = "lyre-ai-screening-20261016-1";

pub fn is_wire_name(names: &[&str], value: &str) -> bool {
    names.contains(&value)
}

fn rename(id: &str, from: &str, to: &str) -> Option<String> {
    let rest = id.strip_prefix(from)?;
    (rest.is_empty() || rest.starts_with(['/', ':'])).then(|| format!("{to}{rest}"))
}

/// Maps a legacy spelling to the current one.
pub fn normalize_lyre_wire_provider_id(id: &str) -> String {
    if id == "lyre-ai" {
        return "amble-ai".to_owned();
    }
    rename(id, "lyre-routing", "amble-routing").unwrap_or_else(|| id.to_owned())
}

/// Maps a current spelling to the one a v0.1.11 peer understands.
pub fn legacy_lyre_wire_provider_id(id: &str) -> String {
    if id == "amble-ai" {
        return "lyre-ai".to_owned();
    }
    rename(id, "amble-routing", "lyre-routing").unwrap_or_else(|| id.to_owned())
}

const PROVIDER_ID_KEYS: [&str; 5] = [
    "provider",
    "providerId",
    "displayProvider",
    "derivedFromProviderId",
    "extends",
];
const PROVIDER_PROJECTION_SKIP_KEYS: [&str; 10] = [
    "timeline", "item", "event", "input", "output", "raw", "metadata", "content", "text",
    "messages",
];

/// Rewrites the provider-id fields of an outbound message for a v0.1.11 peer, leaving free
/// text and timeline content alone. `None` when nothing changes.
pub fn legacy_lyre_wire_provider_ids(value: &Value) -> Option<Value> {
    rewrite(value, 0)
}

fn rewrite(value: &Value, depth: usize) -> Option<Value> {
    if depth > 12 {
        return None;
    }
    let renamed = |text: &str| {
        let mapped = legacy_lyre_wire_provider_id(text);
        (mapped != text).then_some(Value::String(mapped))
    };
    match value {
        Value::Array(items) => {
            let mapped: Vec<Option<Value>> = items.iter().map(|v| rewrite(v, depth + 1)).collect();
            mapped.iter().any(Option::is_some).then(|| {
                mapped
                    .into_iter()
                    .zip(items)
                    .map(|(new, old)| new.unwrap_or_else(|| old.clone()))
                    .collect()
            })
        }
        Value::Object(map) => {
            let mut result = None;
            for (key, entry) in map {
                let key_name = key.as_str();
                if PROVIDER_PROJECTION_SKIP_KEYS.contains(&key_name) {
                    continue;
                }
                let mapped = match entry {
                    Value::String(text) if PROVIDER_ID_KEYS.contains(&key_name) => renamed(text),
                    Value::Array(items) if key_name == "supportedRuntimes" => {
                        let mapped: Vec<Value> = items
                            .iter()
                            .map(|item| {
                                item.as_str()
                                    .and_then(renamed)
                                    .unwrap_or_else(|| item.clone())
                            })
                            .collect();
                        (mapped != *items).then_some(Value::Array(mapped))
                    }
                    _ => rewrite(entry, depth + 1),
                };
                if let Some(mapped) = mapped {
                    result
                        .get_or_insert_with(|| map.clone())
                        .insert(key.clone(), mapped);
                }
            }
            result.map(Value::Object)
        }
        _ => None,
    }
}

/// The text an owner nearby exchange binds, from `owner-nearby.ts`.
pub fn owner_nearby_context(
    offer: &Value,
    permissions: &[&str],
    label: Option<&str>,
) -> Result<String, crate::Failure> {
    let mut sorted = permissions.to_vec();
    sorted.sort_unstable();
    let offer = AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA.validate(offer)?;
    Ok(json!([label.unwrap_or(OWNER_NEARBY_EMIT), offer, sorted]).to_string())
}

pub struct StudioLocalProof<'a> {
    pub path: &'a str,
    pub server_id: &'a str,
    pub daemon_public_key_b64: &'a str,
    pub target: &'a str,
    pub issued_at: &'a str,
    pub nonce: &'a str,
    pub label: Option<&'a str>,
}

/// The signed payload of a studio-local proof, from `studio-local-preview.ts`.
pub fn studio_local_proof_payload(input: &StudioLocalProof<'_>) -> String {
    json!([
        input.label.unwrap_or(STUDIO_LOCAL_PROOF_EMIT),
        input.path,
        input.server_id,
        input.daemon_public_key_b64,
        input.target,
        input.issued_at,
        input.nonce,
    ])
    .to_string()
}

/// A project brief with nothing in it, from `project-memory.ts`.
pub fn empty_project_brief() -> Value {
    json!({
        "owner": PROJECT_BRIEF_OWNER_EMIT,
        "version": 1,
        "recall": true,
        "blockedConversations": [],
        "decisions": [],
        "documents": [],
    })
}
