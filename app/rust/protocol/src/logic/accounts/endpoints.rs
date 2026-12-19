//! `daemon-endpoints.ts`.

use serde_json::Value;
use url::Url;

use super::js_trim;

// The default local daemon port differs from the foundation default so the two products never
// discover each other's daemon.
pub const DEFAULT_DAEMON_PORT: u16 = 6777;
pub const CURRENT_RELAY_PROTOCOL_VERSION: &str = "2";
pub const DEFAULT_RELAY_ENDPOINT: &str = "relay.amblecode.com:443";

/// JavaScript's `decodeURIComponent`; `None` where it would throw.
pub fn decode_uri_component(text: &str) -> Option<String> {
    let mut bytes = text.bytes();
    let mut out = Vec::with_capacity(text.len());
    while let Some(byte) = bytes.next() {
        if byte == b'%' {
            let high = char::from(bytes.next()?).to_digit(16)?;
            let low = char::from(bytes.next()?).to_digit(16)?;
            out.push((high * 16 + low) as u8);
        } else {
            out.push(byte);
        }
    }
    String::from_utf8(out).ok()
}

/// JavaScript's `encodeURIComponent`.
pub fn encode_uri_component(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostPortParts {
    pub host: String,
    pub port: u16,
    pub is_ipv6: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedConnectionUri {
    pub host: String,
    pub port: u16,
    pub is_ipv6: bool,
    pub use_tls: bool,
    pub password: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RelayEndpoint {
    pub endpoint: String,
    pub use_tls: Option<bool>,
}

/// A version 2 pairing offer as `connection-offer-wire.ts` reads it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RelayOffer {
    pub server_id: String,
    pub daemon_public_key_b64: String,
    pub relay: RelayEndpoint,
    /// Whether the daemon requires protected endpoint security.
    pub protected: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedRelayConnectionUri {
    pub offer: RelayOffer,
    pub password: Option<String>,
}

fn query_value(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

fn has_credentials(url: &Url) -> bool {
    !url.username().is_empty() || url.password().is_some_and(|p| !p.is_empty())
}

pub fn parse_relay_connection_uri(input: &str) -> Result<ParsedRelayConnectionUri, String> {
    const INVALID: &str = "Invalid relay connection URI";
    let trimmed = js_trim(input);
    let uri = match trimmed.split_once("#connect=") {
        Some((_, encoded)) => decode_uri_component(encoded).ok_or("URI malformed")?,
        None => trimmed.to_owned(),
    };
    let url = Url::parse(&uri).map_err(|_| INVALID)?;
    let (Some(hostname), Some(port)) = (url.host_str(), url.port()) else {
        return Err(INVALID.into());
    };
    if url.scheme() != "relay" || hostname.is_empty() || has_credentials(&url) {
        return Err(INVALID.into());
    }
    let path = url.path();
    let server_id =
        decode_uri_component(path.strip_prefix('/').unwrap_or(path)).ok_or("URI malformed")?;
    let key = query_value(&url, "key").unwrap_or_default();
    if server_id.is_empty() || key.is_empty() || server_id.contains('/') {
        return Err("Relay connection URI requires a server id and key".into());
    }
    let endpoint = normalize_host_port(&format!("{hostname}:{port}"))?;
    let password = query_value(&url, "password").filter(|p| !p.is_empty());
    let security = query_value(&url, "security");
    if security.as_deref().is_some_and(|mode| mode != "protected") {
        return Err("Relay connection URI has an unsupported security mode".into());
    }
    Ok(ParsedRelayConnectionUri {
        offer: RelayOffer {
            server_id,
            daemon_public_key_b64: key,
            relay: RelayEndpoint {
                endpoint,
                use_tls: Some(query_value(&url, "ssl").as_deref() == Some("true")),
            },
            protected: security.is_some(),
        },
        password,
    })
}

fn parse_url(text: &str) -> Result<Url, String> {
    Url::parse(text).map_err(|error| format!("Invalid URL: {error}"))
}

pub fn serialize_relay_connection_uri(parts: &ParsedRelayConnectionUri) -> Result<String, String> {
    let offer = &parts.offer;
    let mut url = parse_url(&format!(
        "relay://{}/{}",
        offer.relay.endpoint,
        encode_uri_component(&offer.server_id)
    ))?;
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("key", &offer.daemon_public_key_b64);
        if offer.relay.use_tls == Some(true) {
            query.append_pair("ssl", "true");
        }
        if offer.protected {
            query.append_pair("security", "protected");
        }
        if let Some(password) = parts.password.as_deref().filter(|p| !p.is_empty()) {
            query.append_pair("password", password);
        }
    }
    Ok(url.into())
}

/// The relay protocol version a setting names; blank and missing values take `fallback`.
pub fn normalize_relay_protocol_version(
    value: Option<&Value>,
    fallback: Option<&'static str>,
) -> Result<&'static str, String> {
    let fallback = fallback.unwrap_or(CURRENT_RELAY_PROTOCOL_VERSION);
    let normalized = match value {
        None | Some(Value::Null) => return Ok(fallback),
        Some(Value::String(text)) => js_trim(text).to_owned(),
        Some(Value::Number(number)) => match number.as_f64() {
            Some(1.0) => "1".to_owned(),
            Some(2.0) => "2".to_owned(),
            _ => number.to_string(),
        },
        Some(_) => String::new(),
    };
    match normalized.as_str() {
        "" => Ok(fallback),
        "1" => Ok("1"),
        "2" => Ok("2"),
        _ => Err("Relay version must be \"1\" or \"2\"".into()),
    }
}

/// `Number(text)` accepted only as a whole port from 1 to 65535.
fn parse_port(text: &str, context: &str) -> Result<u16, String> {
    text.parse::<u16>()
        .ok()
        .filter(|port| *port >= 1)
        .ok_or_else(|| format!("{context}: port must be between 1 and 65535"))
}

/// Splits at a trailing `:` followed by one to five digits.
fn split_port(text: &str) -> Option<(&str, &str)> {
    let (host, port) = text.rsplit_once(':')?;
    ((1..=5).contains(&port.len()) && port.bytes().all(|b| b.is_ascii_digit()))
        .then_some((host, port))
}

pub fn parse_host_port(input: &str) -> Result<HostPortParts, String> {
    let trimmed = js_trim(input);
    if trimmed.is_empty() {
        return Err("Host is required".into());
    }
    let is_ipv6 = trimmed.starts_with('[');
    let parts = split_port(trimmed).and_then(|(host, port)| {
        if is_ipv6 {
            let inner = host.strip_prefix('[')?.strip_suffix(']')?;
            (!inner.is_empty() && !inner.contains(']')).then_some((inner, port))
        } else {
            let breaks = ['\n', '\r', '\u{2028}', '\u{2029}'];
            (!host.is_empty() && !host.contains(breaks)).then_some((host, port))
        }
    });
    let Some((host, port)) = parts else {
        let example = if is_ipv6 { "[::1]" } else { "localhost" };
        return Err(format!(
            "Invalid host:port (expected {example}:{DEFAULT_DAEMON_PORT})"
        ));
    };
    let host = js_trim(host);
    if host.is_empty() {
        return Err("Host is required".into());
    }
    Ok(HostPortParts {
        host: host.to_owned(),
        port: parse_port(port, "Invalid host:port")?,
        is_ipv6,
    })
}

fn bracketed(host: &str, is_ipv6: bool) -> String {
    if is_ipv6 {
        format!("[{host}]")
    } else {
        host.to_owned()
    }
}

pub fn normalize_host_port(input: &str) -> Result<String, String> {
    let parts = parse_host_port(input)?;
    Ok(format!(
        "{}:{}",
        bracketed(&parts.host, parts.is_ipv6),
        parts.port
    ))
}

pub fn parse_connection_uri(input: &str) -> Result<ParsedConnectionUri, String> {
    let trimmed = js_trim(input);
    if trimmed.is_empty() {
        return Err("Connection URI is required".into());
    }
    let parsed = Url::parse(trimmed).map_err(|_| "Invalid connection URI")?;
    if parsed.scheme() != "tcp" {
        return Err("Connection URI protocol must be tcp:".into());
    }
    let hostname = parsed
        .host_str()
        .filter(|host| !host.is_empty())
        .ok_or("Connection URI host is required")?;
    let port = parsed.port().ok_or("Connection URI port is required")?;
    if has_credentials(&parsed) {
        return Err("Connection URI userinfo is not supported".into());
    }
    let inner = hostname.strip_prefix('[').and_then(|h| h.strip_suffix(']'));
    Ok(ParsedConnectionUri {
        host: inner.unwrap_or(hostname).to_owned(),
        port: parse_port(&port.to_string(), "Invalid connection URI")?,
        is_ipv6: inner.is_some(),
        use_tls: query_value(&parsed, "ssl").as_deref() == Some("true"),
        password: query_value(&parsed, "password").filter(|p| !p.is_empty()),
    })
}

fn create_connection_uri(parts: &ParsedConnectionUri) -> Result<Url, String> {
    let mut url = parse_url(&format!(
        "tcp://{}:{}",
        bracketed(&parts.host, parts.is_ipv6),
        parts.port
    ))?;
    if parts.use_tls {
        url.query_pairs_mut().append_pair("ssl", "true");
    }
    Ok(url)
}

/// The public form, which never carries the password.
pub fn serialize_connection_uri(parts: &ParsedConnectionUri) -> Result<String, String> {
    Ok(create_connection_uri(parts)?.into())
}

pub fn serialize_connection_uri_for_storage(parts: &ParsedConnectionUri) -> Result<String, String> {
    let mut url = create_connection_uri(parts)?;
    if let Some(password) = parts.password.as_deref().filter(|p| !p.is_empty()) {
        url.query_pairs_mut().append_pair("password", password);
    }
    Ok(url.into())
}

pub fn normalize_loopback_to_localhost(endpoint: &str) -> Result<String, String> {
    let parts = parse_host_port(endpoint)?;
    let host = parts.host.as_str();
    let loopback = host == "127.0.0.1"
        || (!parts.is_ipv6 && host == "0.0.0.0")
        || (parts.is_ipv6 && (host == "::1" || host == "::"));
    Ok(if loopback {
        format!("localhost:{}", parts.port)
    } else {
        endpoint.to_owned()
    })
}

pub fn derive_label_from_endpoint(endpoint: &str) -> String {
    parse_host_port(endpoint).map_or_else(|_| "Unnamed Host".to_owned(), |parts| parts.host)
}

fn web_socket_url(endpoint: &str, use_tls: bool) -> Result<Url, String> {
    let parts = parse_host_port(endpoint)?;
    let protocol = if use_tls { "wss" } else { "ws" };
    parse_url(&format!(
        "{protocol}://{}:{}/ws",
        bracketed(&parts.host, parts.is_ipv6),
        parts.port
    ))
}

pub fn build_daemon_web_socket_url(endpoint: &str, use_tls: bool) -> Result<String, String> {
    Ok(web_socket_url(endpoint, use_tls)?.into())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RelayRole {
    Server,
    Client,
}

pub struct RelayWebSocket<'a> {
    pub endpoint: &'a str,
    pub use_tls: bool,
    pub server_id: &'a str,
    pub role: RelayRole,
    /// Routing id the daemon uses for server data sockets. Clients leave it out.
    pub connection_id: Option<&'a str>,
    pub version: Option<&'a str>,
}

pub fn build_relay_web_socket_url(params: &RelayWebSocket<'_>) -> Result<String, String> {
    let mut url = web_socket_url(params.endpoint, params.use_tls)?;
    let version = params.version.map(Value::from);
    let version = normalize_relay_protocol_version(version.as_ref(), None)?;
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("serverId", params.server_id);
        query.append_pair(
            "role",
            match params.role {
                RelayRole::Server => "server",
                RelayRole::Client => "client",
            },
        );
        query.append_pair("v", version);
        if let Some(id) = params.connection_id.filter(|id| !id.is_empty()) {
            query.append_pair("connectionId", id);
        }
    }
    Ok(url.into())
}

/// Fallback for stored relay connections that predate an explicit TLS setting.
pub fn should_use_tls_for_default_hosted_relay(endpoint: &str) -> bool {
    parse_host_port(endpoint).is_ok_and(|parts| parts.port == 443)
}

pub fn extract_host_port_from_web_socket_url(ws_url: &str) -> Result<String, String> {
    let parsed = parse_url(ws_url)?;
    if parsed.scheme() != "ws" && parsed.scheme() != "wss" {
        return Err("Invalid WebSocket URL protocol".into());
    }
    if parsed.path().trim_end_matches('/') != "/ws" {
        return Err("Invalid WebSocket URL (expected /ws path)".into());
    }
    let host = parsed
        .host_str()
        .filter(|host| !host.is_empty())
        .ok_or("Invalid WebSocket URL (missing hostname)")?;
    let port = parsed
        .port_or_known_default()
        .filter(|port| *port >= 1)
        .ok_or("Invalid WebSocket URL (invalid port)")?;
    Ok(format!("{host}:{port}"))
}

pub fn is_relay_client_web_socket_url(url: &str) -> bool {
    Url::parse(url).is_ok_and(|parsed| {
        query_value(&parsed, "role").as_deref() == Some("client")
            && query_value(&parsed, "serverId").is_some()
    })
}
