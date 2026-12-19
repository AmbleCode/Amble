//! The link of `src/workspace-share.ts`.

use serde_json::{json, Map, Value};
use url::form_urlencoded;

use super::js::trim;
use crate::generated::owner_route::AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA;
use crate::generated::remote_access::REMOTE_OFFER_SCHEMA;

pub const WORKSPACE_SHARE_LINK_PREFIX: &str = "amble://shared-chat#";

/// The link for a `WorkspaceShareLink`: `shareId`, `secret`, `expiresAt` and `relay` or `lan`.
pub fn encode_workspace_share_link(link: &Value) -> Result<String, &'static str> {
    let (relay, lan) = (link.get("relay"), link.get("lan"));
    let host = relay.or(lan).ok_or("WORKSPACE_SHARE_NO_ROUTE")?;
    let text = |value: &Value| value.as_str().unwrap_or_default().to_owned();
    let mut fragment = form_urlencoded::Serializer::new(String::new());
    fragment.append_pair("v", "1");
    if let Some(relay) = relay {
        fragment.append_pair("relay", &text(&relay["relayEndpoint"]));
        let tls = if relay["relayUseTls"] == true {
            "1"
        } else {
            "0"
        };
        fragment.append_pair("tls", tls);
    }
    if let Some(lan) = lan {
        let endpoint = &lan["endpoint"];
        let address = text(&endpoint["address"]);
        fragment.append_pair("lan", &format!("{address}:{}", endpoint["port"]));
    }
    // base64url keeps the key intact inside a fragment, where `+` would read as a space.
    let key = text(&host["daemonPublicKeyB64"])
        .replace('+', "-")
        .replace('/', "_");
    fragment
        .append_pair("id", &text(&host["serverId"]))
        .append_pair("k", key.trim_end_matches('='))
        .append_pair("s", &text(&link["secret"]))
        .append_pair("share", &text(&link["shareId"]))
        .append_pair("exp", &link["expiresAt"].to_string());
    Ok(format!(
        "{WORKSPACE_SHARE_LINK_PREFIX}{}",
        fragment.finish()
    ))
}

/// JavaScript's `Number(text)`.
fn number(text: &str) -> Option<f64> {
    let text = trim(text);
    for (prefix, radix) in [("0x", 16), ("0o", 8), ("0b", 2)] {
        if text.len() > 2
            && text
                .get(..2)
                .is_some_and(|p| p.eq_ignore_ascii_case(prefix))
        {
            let digits = &text[2..];
            if !digits.bytes().all(|b| char::from(b).is_digit(radix)) {
                return None;
            }
            return u64::from_str_radix(digits, radix).ok().map(|n| n as f64);
        }
    }
    if text.is_empty() {
        return Some(0.0);
    }
    // Rust also reads "inf" and "nan", which JavaScript does not.
    let decimal = |c: char| c.is_ascii_digit() || matches!(c, '+' | '-' | '.' | 'e' | 'E');
    text.chars().all(decimal).then(|| text.parse().ok())?
}

fn token(value: &str) -> bool {
    value.len() == 43
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn read(value: &str) -> Option<Value> {
    if value.encode_utf16().count() > 2048 {
        return None;
    }
    let query = value.strip_prefix(WORKSPACE_SHARE_LINK_PREFIX)?;
    let query = query.strip_prefix('?').unwrap_or(query);
    let params: Map<String, Value> = form_urlencoded::parse(query.as_bytes())
        .map(|(key, value)| (key.into_owned(), Value::from(value.into_owned())))
        .collect();
    let field = |key: &str| params.get(key).and_then(Value::as_str);
    let short = |key: &str| field(key).filter(|v| (1..=200).contains(&v.encode_utf16().count()));
    if field("v") != Some("1") || !matches!(field("tls"), None | Some("0" | "1")) {
        return None;
    }
    let (server_id, share_id) = (short("id")?, short("share")?);
    let key = field("k").filter(|key| token(key))?;
    let secret = field("s").filter(|secret| token(secret))?;
    let expires_at = number(field("exp")?)?;
    if expires_at <= 0.0 || expires_at.fract() != 0.0 || expires_at > 9_007_199_254_740_991.0 {
        return None;
    }
    let mut standard = key.replace('-', "+").replace('_', "/");
    standard.push_str(&"=".repeat((4 - standard.len() % 4) % 4));
    let mut link = json!({
        "shareId": share_id, "secret": secret, "expiresAt": expires_at as u64,
    });
    if let Some(endpoint) = field("relay").filter(|relay| !relay.is_empty()) {
        link["relay"] = REMOTE_OFFER_SCHEMA
            .validate(&json!({
                "serverId": server_id, "daemonPublicKeyB64": standard,
                "relayEndpoint": endpoint, "relayUseTls": field("tls") != Some("0"),
            }))
            .ok()?;
    }
    if let Some(lan) = field("lan").filter(|lan| !lan.is_empty()) {
        // `slice(0, lastIndexOf(":"))` drops the last character when there is no colon.
        let (address, port) = lan.rsplit_once(':').unwrap_or_else(|| {
            let end = lan.char_indices().next_back().map_or(0, |(at, _)| at);
            (&lan[..end], lan)
        });
        let port = number(port).filter(|port| port.fract() == 0.0 && port.abs() < 1e15);
        link["lan"] = AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA
            .validate(&json!({
                "serverId": server_id, "daemonPublicKeyB64": standard,
                "kind": "lyre-owner-lan-v1",
                "endpoint": { "address": address, "port": port.map(|port| port as i64) },
            }))
            .ok()?;
    }
    (link.get("relay").is_some() || link.get("lan").is_some()).then_some(link)
}

pub fn parse_workspace_share_link(input: &str) -> Result<Value, &'static str> {
    read(trim(input)).ok_or("WORKSPACE_SHARE_INVITATION_INVALID")
}
