//! Small string rules: `amble-link-scheme.ts`, `branch-slug.ts`, `visible-text.ts`,
//! `timeline-identity.ts` and `timeline-turn.ts`.

use std::sync::LazyLock;

use fancy_regex::Regex;
use serde_json::Value;

/// Maps an incoming `amble://` link onto the `lyre://` form the parsers compare against.
pub fn canonical_amble_link_scheme(value: &str) -> String {
    match value.get(..8) {
        Some(scheme) if scheme.eq_ignore_ascii_case("amble://") => {
            format!("lyre://{}", &value[8..])
        }
        _ => value.to_owned(),
    }
}

/// Lowercase letters, digits, hyphens and slashes, at most 100 characters.
pub fn validate_branch_slug(slug: &str) -> Result<(), &'static str> {
    if slug.is_empty() {
        return Err("Branch name cannot be empty");
    }
    if slug.encode_utf16().count() > 100 {
        return Err("Branch name too long (max 100 characters)");
    }
    if !slug
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'/')
    {
        return Err(
            "Branch name must contain only lowercase letters, numbers, hyphens, and forward slashes",
        );
    }
    if slug.starts_with('-') || slug.ends_with('-') {
        return Err("Branch name cannot start or end with a hyphen");
    }
    if slug.contains("--") {
        return Err("Branch name cannot have consecutive hyphens");
    }
    Ok(())
}

pub const MAX_SLUG_LENGTH: usize = 50;

/// Kebab-case for branch names.
pub fn slugify(input: &str) -> String {
    let lower = input.to_lowercase();
    let words: Vec<&str> = lower
        .split(|c: char| !(c.is_ascii_lowercase() || c.is_ascii_digit()))
        .filter(|word| !word.is_empty())
        .collect();
    let mut slug = words.join("-");
    if slug.len() <= MAX_SLUG_LENGTH {
        return slug;
    }
    slug.truncate(MAX_SLUG_LENGTH);
    match slug.rfind('-') {
        Some(hyphen) if hyphen > MAX_SLUG_LENGTH / 2 => slug.truncate(hyphen),
        _ => slug.truncate(slug.trim_end_matches('-').len()),
    }
    slug
}

/// A code counts only where a message starts.
static CODE_PREFIX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(^|\n|:[ \t]+|\][ \t]+)(?:LYRE|PASEO)_[A-Z0-9_]+:[ \t]*").expect("pattern")
});

/// Whether the whole text is a product error code.
pub fn is_product_code(code: &str) -> bool {
    ["LYRE_", "PASEO_"].iter().any(|prefix| {
        code.strip_prefix(prefix).is_some_and(|rest| {
            !rest.is_empty()
                && rest
                    .bytes()
                    .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
        })
    })
}

/// Removes product error codes from what a person reads.
pub fn hide_product_codes(text: &str) -> String {
    if is_product_code(text) {
        return "Something went wrong. Try again.".to_owned();
    }
    let mut current = text.to_owned();
    loop {
        let next = CODE_PREFIX.replace_all(&current, "$1").into_owned();
        if next == current {
            return current;
        }
        current = next;
    }
}

/// The identity a timeline item keeps across updates, if it has one.
pub fn timeline_item_identity(item: &Value) -> Option<String> {
    match item["type"].as_str()? {
        "tool_call" => item["callId"].as_str().map(str::to_owned),
        "plugin" => Some(format!(
            "{}/{}",
            item["pluginId"].as_str()?,
            item["id"].as_str()?
        )),
        _ => None,
    }
}

/// Canonical run identity wins over trigger-shaped rows steered into that run.
pub fn continues_timeline_turn(
    previous_turn_id: Option<&str>,
    next_turn_id: Option<&str>,
    next_is_trigger: bool,
) -> bool {
    match (previous_turn_id, next_turn_id) {
        (Some(previous), Some(next)) => previous == next,
        _ => !next_is_trigger,
    }
}

/// Whether a row starts a turn: a prompt the person or the daemon delivered.
pub fn is_timeline_turn_trigger(kind: &str, name: Option<&str>) -> bool {
    matches!(kind, "user_message" | "provider_switch")
        || (kind == "tool_call"
            && matches!(
                name,
                Some(
                    "heartbeat"
                        | "agent_message"
                        | "agent_finished"
                        | "agent_errored"
                        | "agent_needs_permission"
                        | "agent_closed"
                )
            ))
}
