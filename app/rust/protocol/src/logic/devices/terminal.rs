//! `terminal-activity.ts`.

use serde_json::Value;

/// `deriveTerminalActivityStatusBucket`, for a parsed activity or null.
pub fn derive_terminal_activity_status_bucket(activity: &Value) -> Option<&'static str> {
    match (
        activity["attentionReason"].as_str(),
        activity["state"].as_str(),
    ) {
        (Some("needs_input"), _) => Some("needs_input"),
        (Some("finished"), _) => Some("attention"),
        (_, Some("working")) => Some("running"),
        (_, Some("attention")) => Some("needs_input"),
        _ => None,
    }
}
