//! The comparisons of `src/native-build-readiness.ts`.

use serde_json::Value;

/// Whether two bindings select the same source, target and intent.
pub fn same_native_build_readiness_binding(a: &Value, b: &Value) -> bool {
    let same = |path: &str| a.pointer(path) == b.pointer(path);
    let peers = ["source", "target"].iter().all(|peer| {
        ["serverId", "projectId", "workspaceId"]
            .iter()
            .all(|key| same(&format!("/{peer}/{key}")))
    });
    if !peers || !same("/sourceDigest") || !same("/intent/kind") || !same("/intent/nativeTargetId")
    {
        return false;
    }
    match a["intent"]["kind"].as_str() {
        Some("simulator-preview") => same("/intent/updateMode"),
        Some("native-build") => same("/intent/configuration"),
        Some("ios-signed-export") => same("/intent/method"),
        _ => false,
    }
}

/// The report status that the required items add up to.
pub fn native_build_readiness_aggregate(items: &[Value]) -> &'static str {
    let statuses: Vec<_> = items
        .iter()
        .filter(|item| item["required"] == true)
        .map(|item| item["status"].as_str().unwrap_or_default())
        .collect();
    if statuses.contains(&"unsupported") {
        "unsupported"
    } else if statuses.is_empty()
        || statuses
            .iter()
            .any(|status| matches!(*status, "unknown" | "not-required"))
    {
        "unavailable"
    } else if statuses.contains(&"missing") {
        "needs-setup"
    } else {
        "ready"
    }
}
