//! Ports of the TypeScript functions for accounts, hosts, providers. One owner; see PORTING.md.

mod automatic_keys;
mod endpoints;
mod external_protocol;
mod features;
mod host_target;
mod links;
mod model_retirement;
mod paths;
mod provider_lines;
mod snapshot_codec;
mod ssh;
mod text;
mod usage;
mod wire_names;

pub use automatic_keys::*;
pub use endpoints::*;
pub use external_protocol::*;
pub use features::*;
pub use host_target::*;
pub use links::*;
pub use model_retirement::*;
pub use paths::*;
pub use provider_lines::*;
pub use snapshot_codec::*;
pub use ssh::*;
pub use text::*;
pub use usage::*;
pub use wire_names::*;

use serde_json::Value;

/// Network budget for one account's presentation state.
pub const ACCOUNT_LIST_SYNC_MAX_BYTES: usize = 262_144;

/// The record key an account list entry must be stored under.
pub fn account_list_entry_key(entry: &Value) -> String {
    let text = |key: &str| entry[key].as_str().unwrap_or_default();
    if entry["kind"] == "chat" {
        serde_json::json!(["chat", text("workspaceKey"), text("agentId")]).to_string()
    } else {
        serde_json::json!(["order", text("scope"), text("projectKey")]).to_string()
    }
}

/// Keeps the non-blank commands of a lifecycle setting, whether a string or a list.
pub fn normalize_lifecycle_commands(commands: Option<&Value>) -> Vec<String> {
    let kept = |command: &Value| {
        command
            .as_str()
            .filter(|text| !js_trim(text).is_empty())
            .map(str::to_owned)
    };
    match commands {
        Some(Value::Array(items)) => items.iter().filter_map(kept).collect(),
        Some(command) => kept(command).into_iter().collect(),
        None => Vec::new(),
    }
}

/// JavaScript's `String.prototype.trim`, whose whitespace set differs from Rust's.
pub fn js_trim(text: &str) -> &str {
    text.trim_matches(|c| {
        matches!(c, '\t'..='\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
            | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
    })
}

/// `Number.isFinite(Date.parse(value))` for ISO 8601 strings.
pub fn is_parsable_date(value: &Value) -> bool {
    value.as_str().and_then(iso_millis).is_some()
}

/// `Date.parse` for the ISO 8601 forms `YYYY-MM-DD[THH:MM[:SS[.f]]][Z|±HH:MM]`, in Unix
/// milliseconds. Other formats JavaScript happens to accept are not read. A time without a
/// zone is taken as UTC, where JavaScript uses the computer's local zone.
pub fn iso_millis(text: &str) -> Option<i64> {
    fn digits(text: &str, width: usize) -> Option<i64> {
        (text.len() == width && text.bytes().all(|b| b.is_ascii_digit()))
            .then(|| text.parse().ok())
            .flatten()
    }
    let (date, time) = match text.split_once('T') {
        Some((date, time)) => (date, Some(time)),
        None => (text, None),
    };
    let mut fields = date.split('-');
    let year = digits(fields.next()?, 4)?;
    let month = digits(fields.next()?, 2)?;
    let day = digits(fields.next()?, 2)?;
    if fields.next().is_some() || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    // Days since 1970-01-01 (Howard Hinnant's civil calendar algorithm).
    let shifted = if month <= 2 { year - 1 } else { year };
    let era = shifted.div_euclid(400);
    let year_of_era = shifted - era * 400;
    let day_of_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    let mut millis = (era * 146_097 + day_of_era - 719_468) * 86_400_000;

    let Some(time) = time else {
        return Some(millis);
    };
    let (clock, offset) = match time.find(['Z', '+', '-']) {
        Some(at) => time.split_at(at),
        None => (time, ""),
    };
    let mut fields = clock.splitn(3, ':');
    let hour = digits(fields.next()?, 2)?;
    let minute = digits(fields.next()?, 2)?;
    let (second, fraction) = match fields.next() {
        Some(rest) => match rest.split_once('.') {
            Some((second, fraction)) => (digits(second, 2)?, Some(fraction)),
            None => (digits(rest, 2)?, None),
        },
        None => (0, None),
    };
    if hour > 24 || minute > 59 || second > 59 {
        return None;
    }
    millis += (hour * 3600 + minute * 60 + second) * 1000;
    if let Some(fraction) = fraction {
        if fraction.is_empty() || !fraction.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        // Digits past the third are dropped.
        let kept: String = fraction.chars().chain("00".chars()).take(3).collect();
        millis += kept.parse::<i64>().ok()?;
    }
    if !matches!(offset, "" | "Z") {
        let (hours, minutes) = offset[1..].split_once(':')?;
        let shift = (digits(hours, 2)? * 60 + digits(minutes, 2)?) * 60_000;
        millis += if offset.starts_with('+') {
            -shift
        } else {
            shift
        };
    }
    Some(millis)
}

#[cfg(test)]
mod tests {
    use super::iso_millis;

    #[test]
    fn reads_iso_dates_like_javascript() {
        for (text, millis) in [
            ("1970-01-01", 0),
            ("1970-01-01T00:00Z", 0),
            ("2000-03-01T00:00:00Z", 951_868_800_000),
            ("2026-12-06T12:00:00Z", 1_796_558_400_000),
            ("2026-12-06T13:30:00.1239+01:30", 1_796_558_400_123),
            ("2026-12-06T10:30:00-01:30", 1_796_558_400_000),
        ] {
            assert_eq!(iso_millis(text), Some(millis), "{text}");
        }
        for text in ["soon", "nope", "", "2026-13-01", "2026-01-01T25:00Z"] {
            assert_eq!(iso_millis(text), None, "{text}");
        }
    }
}
