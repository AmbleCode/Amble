//! `daemon-permissions.ts`, `developer-access.ts`, `sidebar-sync.ts` and the committed text
//! rule of `remote-desktop.ts`.

use std::cmp::Ordering;

use serde_json::Value;

use super::js_cmp;

/// `DAEMON_PERMISSIONS`.
pub const DAEMON_PERMISSIONS: [&str; 15] = [
    "daemon.read",
    "daemon.manage",
    "tunnel.manage",
    "access.manage",
    "app.share",
    "workspace.read",
    "workspace.write",
    "workspace.manage",
    "desktop.use",
    "automation.manage",
    "hub.execute",
    "publish.manage",
    "peer.manage",
    "deploy.manage",
    "deploy.admin",
];

/// `DEVELOPER_PERMISSIONS`.
pub const DEVELOPER_PERMISSIONS: [&str; 3] = ["workspace.read", "workspace.write", "daemon.read"];

/// `compareSidebarSyncEntries`: clock, then the source id in code-unit order.
pub fn compare_sidebar_sync_entries(left: &Value, right: &Value) -> Ordering {
    let clock = |entry: &Value| entry["clock"].as_f64().unwrap_or_default();
    let source = |entry: &Value| entry["sourceId"].as_str().unwrap_or_default().to_owned();
    clock(left)
        .total_cmp(&clock(right))
        .then_with(|| js_cmp(&source(left), &source(right)))
}

/// `normalizeStreamText` over UTF-16 units, so that lone surrogates can be refused.
pub fn normalize_stream_text_units(units: &[u16]) -> Option<String> {
    if units.is_empty() || units.len() > 256 {
        return None;
    }
    if units
        .iter()
        .any(|&u| (u < 32 && u != 10 && u != 13) || u == 127)
    {
        return None;
    }
    let text = String::from_utf16(units).ok()?;
    (text.len() <= 1024).then(|| text.replace("\r\n", "\n").replace('\r', "\n"))
}

/// `normalizeStreamText`.
pub fn normalize_stream_text(raw: &Value) -> Option<String> {
    normalize_stream_text_units(&raw.as_str()?.encode_utf16().collect::<Vec<_>>())
}
