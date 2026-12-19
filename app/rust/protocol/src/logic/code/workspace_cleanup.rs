//! The helpers of `src/workspace-cleanup.ts`.

use serde_json::Value;

use super::js::items;

/// Selectability follows the host's verdict.
pub fn is_workspace_cleanup_candidate_selectable(candidate: &Value) -> bool {
    candidate["tier"] != "protected" && items(&candidate["blockers"]).is_empty()
}

/// `value.toFixed(digits)`: an exact tie rounds up, where Rust's formatter rounds to even.
fn to_fixed(value: f64, digits: usize) -> String {
    // The values come from divisions by 1024, so 80 decimals print them exactly.
    let exact = format!("{value:.80}");
    let (whole, fraction) = exact.split_once('.').unwrap_or((&exact, ""));
    let mut kept: Vec<u8> = whole.bytes().chain(fraction.bytes().take(digits)).collect();
    if fraction.as_bytes().get(digits).is_some_and(|d| *d >= b'5') {
        let mut at = kept.len();
        loop {
            if at == 0 {
                kept.insert(0, b'1');
                break;
            }
            at -= 1;
            if kept[at] < b'9' {
                kept[at] += 1;
                break;
            }
            kept[at] = b'0';
        }
    }
    let mut text: String = kept.into_iter().map(char::from).collect();
    if digits > 0 {
        text.insert(text.len() - digits, '.');
    }
    text
}

pub fn format_workspace_cleanup_bytes(bytes: Option<f64>) -> String {
    let Some(bytes) = bytes.filter(|bytes| bytes.is_finite() && *bytes >= 0.0) else {
        return "Size unavailable".to_owned();
    };
    if bytes < 1024.0 {
        return format!("{bytes} B");
    }
    const UNITS: [&str; 4] = ["KB", "MB", "GB", "TB"];
    let mut value = bytes / 1024.0;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    let digits = if value >= 100.0 {
        0
    } else if value >= 10.0 {
        1
    } else {
        2
    };
    format!("{} {}", to_fixed(value, digits), UNITS[unit])
}
