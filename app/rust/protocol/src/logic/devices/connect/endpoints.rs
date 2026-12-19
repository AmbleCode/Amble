//! `daemon-endpoints.ts`: connection and relay URIs.

use serde_json::Value;
use url::Url;

use super::js_trim;
use crate::logic::devices::js::{decode_uri_component, number_to_string};

pub const DEFAULT_DAEMON_PORT: u16 = 6777;
pub const CURRENT_RELAY_PROTOCOL_VERSION: &str = "2";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostPort {
    pub host: String,
    pub port: u16,
    pub is_ipv6: bool,
}

/// `ParsedConnectionUri`; `password` is absent rather than empty.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConnectionUri {
    pub host: String,
    pub port: u16,
    pub is_ipv6: bool,
    pub use_tls: bool,
    pub password: Option<String>,
}

/// The offer inside a relay URI. It is always version 2.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RelayOffer {
    pub server_id: String,
    pub daemon_public_key_b64: String,
    pub endpoint: String,
    pub use_tls: bool,
    /// `minimumSecurityMode: "protected"`.
    pub protected: bool,
}

/// `ParsedRelayConnectionUri`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RelayConnectionUri {
    pub offer: RelayOffer,
    pub password: Option<String>,
}

fn query(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

fn has_userinfo(url: &Url) -> bool {
    !url.username().is_empty() || url.password().is_some_and(|p| !p.is_empty())
}

/// `encodeURIComponent`.
fn encode_uri_component(text: &str) -> String {
    let mut out = String::new();
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

pub fn parse_relay_connection_uri(input: &str) -> Result<RelayConnectionUri, String> {
    const INVALID: &str = "Invalid relay connection URI";
    let trimmed = js_trim(input);
    let uri = match trimmed.split_once("#connect=") {
        Some((_, rest)) => decode_uri_component(rest).ok_or("URI malformed")?,
        None => trimmed.to_owned(),
    };
    let url = Url::parse(&uri).map_err(|_| INVALID)?;
    let (Some(host), Some(port)) = (url.host_str().filter(|h| !h.is_empty()), url.port()) else {
        return Err(INVALID.into());
    };
    if url.scheme() != "relay" || has_userinfo(&url) {
        return Err(INVALID.into());
    }
    let path = url.path().get(1..).unwrap_or_default();
    let server_id = decode_uri_component(path).ok_or("URI malformed")?;
    let key = query(&url, "key").unwrap_or_default();
    if server_id.is_empty() || key.is_empty() || server_id.contains('/') {
        return Err("Relay connection URI requires a server id and key".into());
    }
    let endpoint = normalize_host_port(&format!("{host}:{port}"))?;
    let password = query(&url, "password").filter(|p| !p.is_empty());
    let security = query(&url, "security");
    if security.as_deref().is_some_and(|s| s != "protected") {
        return Err("Relay connection URI has an unsupported security mode".into());
    }
    Ok(RelayConnectionUri {
        offer: RelayOffer {
            server_id,
            daemon_public_key_b64: key,
            endpoint,
            use_tls: query(&url, "ssl").as_deref() == Some("true"),
            protected: security.is_some(),
        },
        password,
    })
}

pub fn serialize_relay_connection_uri(parts: &RelayConnectionUri) -> Result<String, String> {
    let offer = &parts.offer;
    let server_id = encode_uri_component(&offer.server_id);
    let mut url = Url::parse(&format!("relay://{}/{server_id}", offer.endpoint))
        .map_err(|_| "Invalid URL")?;
    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("key", &offer.daemon_public_key_b64);
        if offer.use_tls {
            pairs.append_pair("ssl", "true");
        }
        if offer.protected {
            pairs.append_pair("security", "protected");
        }
        if let Some(password) = parts.password.as_deref().filter(|p| !p.is_empty()) {
            pairs.append_pair("password", password);
        }
    }
    Ok(url.into())
}

/// `normalizeRelayProtocolVersion`; `Value::Null` stands for `null` and `undefined`.
pub fn normalize_relay_protocol_version(value: &Value) -> Result<&'static str, String> {
    let normalized = match value {
        Value::String(text) => js_trim(text).to_owned(),
        Value::Number(n) => number_to_string(n.as_f64().unwrap_or(f64::NAN)),
        _ => String::new(),
    };
    match normalized.as_str() {
        "" => Ok(CURRENT_RELAY_PROTOCOL_VERSION),
        "1" => Ok("1"),
        "2" => Ok("2"),
        _ => Err("Relay version must be \"1\" or \"2\"".into()),
    }
}

fn parse_port(text: &str, context: &str) -> Result<u16, String> {
    text.parse::<u16>()
        .ok()
        .filter(|port| *port >= 1)
        .ok_or_else(|| format!("{context}: port must be between 1 and 65535"))
}

/// Splits `…:<1-5 digits>`, the tail both host:port patterns share.
fn split_port(text: &str) -> Option<(&str, &str)> {
    let (head, port) = text.rsplit_once(':')?;
    ((1..=5).contains(&port.len()) && port.bytes().all(|b| b.is_ascii_digit()))
        .then_some((head, port))
}

pub fn parse_host_port(input: &str) -> Result<HostPort, String> {
    let trimmed = js_trim(input);
    if trimmed.is_empty() {
        return Err("Host is required".into());
    }
    let is_ipv6 = trimmed.starts_with('[');
    let matched = split_port(trimmed).and_then(|(head, port)| {
        let host = if is_ipv6 {
            let inner = head.strip_prefix('[')?.strip_suffix(']')?;
            (!inner.contains(']')).then_some(inner)?
        } else {
            // `.` in a JavaScript pattern stops at line terminators.
            (!head.contains(['\n', '\r', '\u{2028}', '\u{2029}'])).then_some(head)?
        };
        (!host.is_empty()).then_some((host, port))
    });
    let Some((host, port)) = matched else {
        let example = if is_ipv6 { "[::1]" } else { "localhost" };
        return Err(format!(
            "Invalid host:port (expected {example}:{DEFAULT_DAEMON_PORT})"
        ));
    };
    let host = js_trim(host);
    if host.is_empty() {
        return Err("Host is required".into());
    }
    Ok(HostPort {
        host: host.to_owned(),
        port: parse_port(port, "Invalid host:port")?,
        is_ipv6,
    })
}

fn authority(host: &str, port: u16, is_ipv6: bool) -> String {
    if is_ipv6 {
        format!("[{host}]:{port}")
    } else {
        format!("{host}:{port}")
    }
}

pub fn normalize_host_port(input: &str) -> Result<String, String> {
    let target = parse_host_port(input)?;
    Ok(authority(&target.host, target.port, target.is_ipv6))
}

pub fn parse_connection_uri(input: &str) -> Result<ConnectionUri, String> {
    let trimmed = js_trim(input);
    if trimmed.is_empty() {
        return Err("Connection URI is required".into());
    }
    let url = Url::parse(trimmed).map_err(|_| "Invalid connection URI")?;
    if url.scheme() != "tcp" {
        return Err("Connection URI protocol must be tcp:".into());
    }
    let Some(hostname) = url.host_str().filter(|h| !h.is_empty()) else {
        return Err("Connection URI host is required".into());
    };
    let Some(port) = url.port() else {
        return Err("Connection URI port is required".into());
    };
    if has_userinfo(&url) {
        return Err("Connection URI userinfo is not supported".into());
    }
    let bracketed = hostname
        .strip_prefix('[')
        .and_then(|h| h.strip_suffix(']'));
    Ok(ConnectionUri {
        host: bracketed.unwrap_or(hostname).to_owned(),
        port: parse_port(&port.to_string(), "Invalid connection URI")?,
        is_ipv6: bracketed.is_some(),
        use_tls: query(&url, "ssl").as_deref() == Some("true"),
        password: query(&url, "password").filter(|p| !p.is_empty()),
    })
}

fn create_connection_uri(parts: &ConnectionUri) -> Result<Url, String> {
    let authority = authority(&parts.host, parts.port, parts.is_ipv6);
    let mut url = Url::parse(&format!("tcp://{authority}")).map_err(|_| "Invalid URL")?;
    if parts.use_tls {
        url.query_pairs_mut().append_pair("ssl", "true");
    }
    Ok(url)
}

pub fn serialize_connection_uri(parts: &ConnectionUri) -> Result<String, String> {
    Ok(create_connection_uri(parts)?.into())
}

pub fn serialize_connection_uri_for_storage(parts: &ConnectionUri) -> Result<String, String> {
    let mut url = create_connection_uri(parts)?;
    if let Some(password) = parts.password.as_deref().filter(|p| !p.is_empty()) {
        url.query_pairs_mut().append_pair("password", password);
    }
    Ok(url.into())
}

fn websocket_url(endpoint: &str, use_tls: bool) -> Result<Url, String> {
    let authority = normalize_host_port(endpoint)?;
    let protocol = if use_tls { "wss" } else { "ws" };
    Url::parse(&format!("{protocol}://{authority}/ws")).map_err(|_| "Invalid URL".into())
}

pub fn build_daemon_web_socket_url(endpoint: &str, use_tls: bool) -> Result<String, String> {
    Ok(websocket_url(endpoint, use_tls)?.into())
}

/// The argument of `buildRelayWebSocketUrl`.
#[derive(Debug, Clone, Default)]
pub struct RelayWebSocketUrl<'a> {
    pub endpoint: &'a str,
    pub use_tls: bool,
    pub server_id: &'a str,
    /// `server` or `client`.
    pub role: &'a str,
    pub connection_id: Option<&'a str>,
    pub version: Option<Value>,
}

pub fn build_relay_web_socket_url(params: &RelayWebSocketUrl) -> Result<String, String> {
    let mut url = websocket_url(params.endpoint, params.use_tls)?;
    let version =
        normalize_relay_protocol_version(params.version.as_ref().unwrap_or(&Value::Null))?;
    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("serverId", params.server_id);
        pairs.append_pair("role", params.role);
        pairs.append_pair("v", version);
        if let Some(id) = params.connection_id.filter(|id| !id.is_empty()) {
            pairs.append_pair("connectionId", id);
        }
    }
    Ok(url.into())
}

/// `shouldUseTlsForDefaultHostedRelay`.
pub fn should_use_tls_for_default_hosted_relay(endpoint: &str) -> bool {
    parse_host_port(endpoint).is_ok_and(|target| target.port == 443)
}

pub fn extract_host_port_from_web_socket_url(ws_url: &str) -> Result<String, String> {
    let url = Url::parse(ws_url).map_err(|_| "Invalid URL")?;
    if url.scheme() != "ws" && url.scheme() != "wss" {
        return Err("Invalid WebSocket URL protocol".into());
    }
    if url.path().trim_end_matches('/') != "/ws" {
        return Err("Invalid WebSocket URL (expected /ws path)".into());
    }
    // `port` is `None` exactly for the scheme's default.
    let default = if url.scheme() == "wss" { 443 } else { 80 };
    let port = url.port().unwrap_or(default);
    let Some(host) = url.host_str().filter(|h| !h.is_empty()) else {
        return Err("Invalid WebSocket URL (missing hostname)".into());
    };
    if port == 0 {
        return Err("Invalid WebSocket URL (invalid port)".into());
    }
    Ok(format!("{host}:{port}"))
}
