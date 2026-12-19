//! Ports of the screen functions: clipboard, previews, whole desktop, native accounts.

use serde_json::{json, Value};

use super::js;
use crate::generated::{native_browser_lan, whole_desktop};

/// `NATIVE_CLIPBOARD_MAX_BYTES`.
pub const NATIVE_CLIPBOARD_MAX_BYTES: usize = 65_536;

/// `isValidNativeClipboardText`. A Rust string cannot hold a lone surrogate.
pub fn is_valid_native_clipboard_text(text: &str) -> bool {
    !text.contains('\0') && text.len() <= NATIVE_CLIPBOARD_MAX_BYTES
}

/// `isValidNativeClipboardText` of an `unknown` value.
pub fn is_valid_native_clipboard_value(value: &Value) -> bool {
    value.as_str().is_some_and(is_valid_native_clipboard_text)
}

/// `NATIVE_SNAPSHOT_MAX_BASE64_BYTES`.
pub const NATIVE_SNAPSHOT_MAX_BASE64_BYTES: usize = 2_000_000;

/// `STREAM_WHOLE_DESKTOP_FEATURE`.
pub const STREAM_WHOLE_DESKTOP_FEATURE: &str = "streamWholeDesktop";

/// `encodeInputProtectedNotice`.
pub fn encode_input_protected_notice(protected_now: bool) -> String {
    js::stringify(&json!({ "type": "input-protected", "protected": protected_now }))
}

/// `parseInputProtectedNotice`: the reported state, or `None` for anything else.
pub fn parse_input_protected_notice(data: &Value) -> Option<bool> {
    let text = data.as_str()?;
    if text.encode_utf16().count() > 128 {
        return None;
    }
    let value: Value = serde_json::from_str(text).ok()?;
    if value.get("type")?.as_str()? != "input-protected" {
        return None;
    }
    value.get("protected")?.as_bool()
}

/// `STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS`.
pub fn stream_virtual_display_custom_limits() -> Value {
    json!({
        "minWidth": 320,
        "maxWidth": 7680,
        "minHeight": 200,
        "maxHeight": 7680,
        "maxPixels": 16_777_216,
        "refreshHz": 60,
    })
}

/// `STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS`.
pub fn stream_virtual_display_custom_refresh_limits() -> Value {
    json!({ "minHz": 30, "maxHz": 240 })
}

/// `supportsVirtualDisplaySelection`.
pub fn supports_virtual_display_selection(capability: Option<&Value>, selection: &Value) -> bool {
    let Some(capability) = capability else {
        return false;
    };
    let number = |value: &Value, key: &str| value.get(key).and_then(Value::as_f64);
    if let Some(kind) = selection.get("kind") {
        if kind == "automatic" {
            return capability.get("automaticMode") == Some(&Value::Bool(true));
        }
        let Some(bounds) = capability.get("customMode") else {
            return false;
        };
        if whole_desktop::STREAM_VIRTUAL_DISPLAY_CUSTOM_MODE_SCHEMA
            .validate(selection)
            .is_err()
        {
            return false;
        }
        let (Some(width), Some(height), Some(refresh)) = (
            number(selection, "width"),
            number(selection, "height"),
            number(selection, "refreshHz"),
        ) else {
            return false;
        };
        // A missing bound compares false, as `undefined` does.
        let at_least = |value: f64, key: &str| number(bounds, key).is_some_and(|min| value >= min);
        let at_most = |value: f64, key: &str| number(bounds, key).is_some_and(|max| value <= max);
        return at_least(width, "minWidth")
            && at_most(width, "maxWidth")
            && at_least(height, "minHeight")
            && at_most(height, "maxHeight")
            && at_most(width * height, "maxPixels")
            && (number(bounds, "refreshHz") == Some(refresh)
                || capability.get("customRefreshRate").is_some_and(|rate| {
                    number(rate, "minHz").is_some_and(|min| refresh >= min)
                        && number(rate, "maxHz").is_some_and(|max| refresh <= max)
                }));
    }
    capability
        .get("modes")
        .and_then(Value::as_array)
        .is_some_and(|modes| {
            modes.iter().any(|mode| {
                ["width", "height", "refreshHz"]
                    .iter()
                    .all(|key| number(mode, key) == number(selection, key))
            })
        })
}

/// `NATIVE_BROWSER_LAN_PROOF_CONTEXT`.
pub const NATIVE_BROWSER_LAN_PROOF_CONTEXT: &str = "lyre.browser.preview.native-lan.v1";

/// `nativeBrowserLanProofMessage`. `Err` where TypeScript throws.
pub fn native_browser_lan_proof_message(raw: &Value, window: f64) -> Result<String, String> {
    let binding = native_browser_lan::NATIVE_BROWSER_LAN_BINDING_SCHEMA
        .validate(raw)
        .map_err(|failure| failure.to_string())?;
    // `z.number().int().nonnegative().max(999_999_999_999)`.
    if window.fract() != 0.0 || !(0.0..=999_999_999_999.0).contains(&window) {
        return Err("invalid proof window".to_owned());
    }
    let mut fields: Vec<Value> = [
        "serverId",
        "deviceId",
        "projectId",
        "workspaceId",
        "scriptName",
        "targetId",
        "grant",
    ]
    .iter()
    .map(|key| binding[*key].clone())
    .collect();
    fields.push(json!(window));
    Ok(format!(
        "{NATIVE_BROWSER_LAN_PROOF_CONTEXT}\0{}",
        js::stringify(&Value::Array(fields))
    ))
}

/// `sameNativeBuildReadinessBinding` over two validated bindings.
pub fn same_native_build_readiness_binding(a: &Value, b: &Value) -> bool {
    let peer = |key: &str| {
        ["serverId", "projectId", "workspaceId"]
            .iter()
            .all(|field| a[key].get(field) == b[key].get(field))
    };
    let (x, y) = (&a["intent"], &b["intent"]);
    let same = |field: &str| x.get(field) == y.get(field);
    if !peer("source")
        || !peer("target")
        || a.get("sourceDigest") != b.get("sourceDigest")
        || !same("kind")
        || !same("nativeTargetId")
    {
        return false;
    }
    match x["kind"].as_str() {
        Some("simulator-preview") => same("updateMode"),
        Some("native-build") => same("configuration"),
        Some("ios-signed-export") => same("method"),
        _ => false,
    }
}

/// `nativeBuildReadinessAggregate` over validated requirements.
pub fn native_build_readiness_aggregate(items: &[Value]) -> &'static str {
    let required: Vec<&Value> = items
        .iter()
        .filter(|item| item["required"] == Value::Bool(true))
        .collect();
    let any = |status: &str| required.iter().any(|item| item["status"] == status);
    if any("unsupported") {
        "unsupported"
    } else if required.is_empty() || any("unknown") || any("not-required") {
        "unavailable"
    } else if any("missing") {
        "needs-setup"
    } else {
        "ready"
    }
}

/// The fields of `SwitchableProvider`.
#[derive(Debug, Clone, Copy, Default)]
pub struct SwitchableProvider<'a> {
    pub direct_key_source: Option<&'a str>,
    pub cli_account_source: Option<&'a str>,
    pub cli_account_service: Option<&'a str>,
}

/// `requiresNativeAccountService`.
pub fn requires_native_account_service(provider: &str) -> bool {
    matches!(provider, "pi" | "omp" | "opencode")
}

/// `/^[a-z0-9][a-z0-9._-]{0,99}$/`.
fn is_account_service(service: &str) -> bool {
    let plain = |c: u8| c.is_ascii_lowercase() || c.is_ascii_digit();
    service.len() <= 100
        && service.bytes().next().is_some_and(plain)
        && service.bytes().all(|c| plain(c) || b"._-".contains(&c))
}

/// `providerSwitchingSource`.
pub fn provider_switching_source(provider: Option<&SwitchableProvider>) -> Option<String> {
    let provider = provider?;
    let Some(source) = provider.cli_account_source.filter(|s| !s.is_empty()) else {
        return provider.direct_key_source.map(str::to_owned);
    };
    if !requires_native_account_service(source) {
        return Some(format!("cli:{source}"));
    }
    provider
        .cli_account_service
        .filter(|service| is_account_service(service))
        .map(|service| format!("cli:{source}:{service}"))
}

/// `distinctSwitchingProviders`; `key` reads `cliAccountKey`.
pub fn distinct_switching_providers<'a, T>(
    providers: &'a [T],
    key: impl Fn(&'a T) -> Option<&'a str>,
) -> Vec<&'a T> {
    let mut homes = std::collections::HashSet::new();
    providers
        .iter()
        .filter(|provider| match key(provider) {
            Some(home) if !home.is_empty() => homes.insert(home),
            _ => true,
        })
        .collect()
}

/// `nativeAccountGroupLabel`.
pub fn native_account_group_label(source: &str) -> String {
    let mut parts = source.split(':').skip(1);
    let provider = parts.next().unwrap_or("");
    let service = parts.next();
    let label = match provider {
        "codex" => "Codex",
        "claude" => "Claude",
        "gemini" => "Gemini CLI",
        "copilot" => "Copilot",
        "pi" => "Pi",
        "omp" => "Oh My Pi",
        "opencode" => "OpenCode",
        other => other,
    };
    let named = match (provider, service) {
        ("opencode", Some("opencode-go")) => Some("Go"),
        ("opencode", Some("opencode" | "opencode-zen")) => Some("Zen"),
        _ => None,
    };
    if let Some(named) = named {
        return format!("{label} {named} accounts");
    }
    match service.filter(|s| !s.is_empty()) {
        Some(service) => format!("{label} · {service} accounts"),
        None => format!("{label} accounts"),
    }
}

/// `NATIVE_ARTIFACT_EXPORT_LIMITS.artifactBytes`.
pub const NATIVE_ARTIFACT_EXPORT_MAX_ARTIFACT_BYTES: u64 = 4 * 1024 * 1024 * 1024;

pub const NATIVE_PREVIEW_CHANNEL_VERSION: u32 = 2;
pub const NATIVE_PREVIEW_MAX_FRAME_BYTES: usize = 16 * 1024 * 1024;
pub const NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES: usize = 60 * 1024;
pub const NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES: usize = 16;
pub const NATIVE_PREVIEW_FRAME_CHUNK_BYTES: usize =
    NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES;
pub const NATIVE_PREVIEW_MAX_FRAME_CHUNKS: usize =
    NATIVE_PREVIEW_MAX_FRAME_BYTES.div_ceil(NATIVE_PREVIEW_FRAME_CHUNK_BYTES);
pub const NATIVE_PREVIEW_FRAME_V3_VERSION: u32 = 3;
pub const NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES: usize = 512 * 1024;
pub const NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES: usize =
    NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES;
