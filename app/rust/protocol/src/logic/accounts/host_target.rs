//! `host-target.ts`: the shared saved-host and command line connection grammar.

use std::sync::LazyLock;

use fancy_regex::Regex;
use serde_json::Value;
use url::Url;

use super::{
    build_daemon_web_socket_url, build_relay_web_socket_url, encode_uri_component, js_trim,
    normalize_host_port, parse_connection_uri, parse_relay_connection_uri, parse_ssh_transport_uri,
    should_use_tls_for_default_hosted_relay, RelayEndpoint, RelayOffer, RelayRole, RelayWebSocket,
    SshTransportTarget,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HostTarget {
    Ssh {
        ssh: SshTransportTarget,
        password: Option<String>,
        description: String,
    },
    Socket {
        url: String,
        socket_path: Option<String>,
        password: Option<String>,
        offer: Option<RelayOffer>,
        description: String,
    },
}

impl HostTarget {
    /// Display text that never carries credentials.
    pub fn description(&self) -> &str {
        match self {
            Self::Ssh { description, .. } | Self::Socket { description, .. } => description,
        }
    }
}

/// The only error [`parse_host_target`] reports, so input is never echoed.
pub const INVALID_HOST_CONNECTION: &str = "Invalid host connection. Use host:port, ws(s)://, \
tcp://, unix://, pipe://, ssh:// or a pairing URL.";

pub fn parse_host_target(input: &str) -> Result<HostTarget, &'static str> {
    parse(js_trim(input)).ok_or(INVALID_HOST_CONNECTION)
}

/// The listen address a daemon on this machine records when it serves this target, or `None`
/// for targets that reach the daemon through SSH or a relay.
pub fn local_listen_of_host_target(target: &HostTarget) -> Option<String> {
    let HostTarget::Socket {
        url,
        socket_path,
        offer: None,
        ..
    } = target
    else {
        return None;
    };
    if let Some(path) = socket_path {
        let scheme = if url.starts_with("ws+unix:") {
            "unix"
        } else {
            "pipe"
        };
        return Some(format!("{scheme}://{path}"));
    }
    let url = Url::parse(url).ok()?;
    Some(format!(
        "{}:{}",
        url.host_str().unwrap_or_default(),
        url.port_or_known_default().unwrap_or(80)
    ))
}

static ENDPOINT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*|\[[0-9a-fA-F:.]+\]):[0-9]{1,5}$").expect("pattern")
});

/// A bare endpoint has exactly one authority.
fn validated_endpoint(input: &str) -> Option<String> {
    if !ENDPOINT.is_match(input).unwrap_or(false) {
        return None;
    }
    // URL parsing validates IPv6 literals and rejects invalid authority and port encodings.
    Url::parse(&format!("http://{input}"))
        .ok()?
        .host_str()
        .filter(|host| !host.is_empty())?;
    normalize_host_port(input).ok()
}

/// Base64 as `atob` reads it after the URL-safe characters are mapped back.
fn decode_base64_url(input: &str) -> Option<Vec<u8>> {
    let mut text: Vec<u8> = input
        .bytes()
        .filter(|b| !matches!(b, b'\t' | b'\n' | 0x0c | b'\r' | b' '))
        .collect();
    for _ in 0..2 {
        if text.last() == Some(&b'=') {
            text.pop();
        }
    }
    if text.len() % 4 == 1 {
        return None;
    }
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    let (mut bits, mut count) = (0u32, 0);
    for byte in text {
        let sextet = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            _ => return None,
        };
        bits = (bits << 6) | u32::from(sextet);
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
        }
    }
    Some(out)
}

fn read_offer(payload: &Value) -> Option<RelayOffer> {
    let text = |value: &Value| value.as_str().filter(|s| !s.is_empty()).map(str::to_owned);
    if payload["v"].as_f64() != Some(2.0) {
        return None;
    }
    let relay = payload["relay"].as_object()?;
    let use_tls = match relay.get("useTls") {
        None => None,
        Some(value) => Some(value.as_bool()?),
    };
    let protected = match payload.get("minimumSecurityMode") {
        None => false,
        Some(mode) if mode == "protected" => true,
        Some(_) => return None,
    };
    Some(RelayOffer {
        server_id: text(&payload["serverId"])?,
        daemon_public_key_b64: text(&payload["daemonPublicKeyB64"])?,
        relay: RelayEndpoint {
            endpoint: text(relay.get("endpoint")?)?,
            use_tls,
        },
        protected,
    })
}

/// The `#offer=` fragment of a pairing URL, if any. `Some(None)` is a malformed offer.
fn offer_from_url(input: &str) -> Option<Option<RelayOffer>> {
    let (_, encoded) = input.split_once("#offer=")?;
    let encoded = js_trim(encoded);
    if encoded.is_empty() {
        return None;
    }
    let payload = decode_base64_url(encoded)
        .and_then(|bytes| String::from_utf8(bytes).ok())
        .and_then(|json| {
            serde_json::from_str::<Value>(json.strip_prefix('\u{feff}').unwrap_or(&json)).ok()
        });
    Some(payload.as_ref().and_then(read_offer))
}

fn parse(input: &str) -> Option<HostTarget> {
    if input.is_empty() {
        return None;
    }
    if input.starts_with("ssh://") {
        return ssh_target(input);
    }
    if input.starts_with("relay://") || input.contains("#connect=") {
        let relay = parse_relay_connection_uri(input).ok()?;
        return relay_target(relay.offer, relay.password);
    }
    if let Some(offer) = offer_from_url(input) {
        return relay_target(offer?, None);
    }
    let socket = ["unix://", "pipe://", "/", "~", "\\\\.\\pipe\\"];
    if socket.iter().any(|prefix| input.starts_with(prefix)) {
        let path = input
            .strip_prefix("unix://")
            .or_else(|| input.strip_prefix("pipe://"))
            .unwrap_or(input);
        if path.is_empty() || path == "~" {
            return None;
        }
        let pipe = input.starts_with("pipe://") || input.starts_with("\\\\.\\pipe\\");
        return Some(HostTarget::Socket {
            url: if pipe {
                "ws://localhost/ws".to_owned()
            } else {
                format!("ws+unix://{path}:/ws")
            },
            socket_path: Some(path.to_owned()),
            password: None,
            offer: None,
            description: format!("{}://{path}", if pipe { "pipe" } else { "unix" }),
        });
    }
    if input.starts_with("tcp://") {
        return tcp_target(input);
    }
    if input.starts_with("ws://") || input.starts_with("wss://") {
        return websocket_target(input);
    }
    let bare_port = input.bytes().all(|b| b.is_ascii_digit());
    let endpoint = validated_endpoint(&if bare_port {
        format!("127.0.0.1:{input}")
    } else {
        input.to_owned()
    })?;
    Some(HostTarget::Socket {
        url: build_daemon_web_socket_url(&endpoint, false).ok()?,
        socket_path: None,
        password: None,
        offer: None,
        description: format!("tcp://{endpoint}"),
    })
}

fn relay_target(offer: RelayOffer, password: Option<String>) -> Option<HostTarget> {
    let endpoint = validated_endpoint(&offer.relay.endpoint)?;
    let url = build_relay_web_socket_url(&RelayWebSocket {
        endpoint: &endpoint,
        server_id: &offer.server_id,
        role: RelayRole::Client,
        use_tls: offer
            .relay
            .use_tls
            .unwrap_or_else(|| should_use_tls_for_default_hosted_relay(&offer.relay.endpoint)),
        connection_id: None,
        version: None,
    })
    .ok()?;
    let description = format!(
        "relay://{endpoint}/{}",
        encode_uri_component(&offer.server_id)
    );
    Some(HostTarget::Socket {
        url,
        socket_path: None,
        password,
        offer: Some(offer),
        description,
    })
}

fn tcp_target(input: &str) -> Option<HostTarget> {
    let uri = Url::parse(input).ok()?;
    if !matches!(uri.path(), "" | "/") || uri.fragment().is_some_and(|f| !f.is_empty()) {
        return None;
    }
    let parts = parse_connection_uri(input).ok()?;
    let host = if parts.is_ipv6 {
        format!("[{}]", parts.host)
    } else {
        parts.host
    };
    let endpoint = validated_endpoint(&format!("{host}:{}", parts.port))?;
    Some(HostTarget::Socket {
        url: build_daemon_web_socket_url(&endpoint, parts.use_tls).ok()?,
        socket_path: None,
        password: parts.password,
        offer: None,
        description: format!("tcp://{endpoint}"),
    })
}

fn owned_pairs(url: &Url) -> Vec<(String, String)> {
    url.query_pairs()
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect()
}

/// `searchParams.delete("password")`, which rewrites the whole query. Returns the removed values.
fn take_passwords(url: &mut Url) -> Vec<String> {
    if url.query().is_none() {
        return Vec::new();
    }
    let (passwords, kept): (Vec<_>, Vec<_>) = owned_pairs(url)
        .into_iter()
        .partition(|(key, _)| key == "password");
    url.set_query(None);
    if !kept.is_empty() {
        url.query_pairs_mut().extend_pairs(kept);
    }
    passwords.into_iter().map(|(_, value)| value).collect()
}

fn websocket_target(input: &str) -> Option<HostTarget> {
    let mut url = Url::parse(input).ok()?;
    if url.host_str().is_none_or(str::is_empty)
        || !url.username().is_empty()
        || url.password().is_some_and(|p| !p.is_empty())
        || url.fragment().is_some_and(|f| !f.is_empty())
    {
        return None;
    }
    // Unknown query parameters may hold credentials; discovery shows only the origin.
    if url.path() == "/" {
        url.set_path("/ws");
    }
    let password = take_passwords(&mut url).into_iter().next();
    let description = url.origin().ascii_serialization();
    Some(HostTarget::Socket {
        url: url.into(),
        socket_path: None,
        password,
        offer: None,
        description,
    })
}

fn ssh_target(input: &str) -> Option<HostTarget> {
    let mut uri = Url::parse(input).ok()?;
    let passwords = take_passwords(&mut uri);
    if passwords.len() > 1 {
        return None;
    }
    let password = passwords.into_iter().next().filter(|p| !p.is_empty());
    let ssh = parse_ssh_transport_uri(uri.as_str()).ok()?;
    let port = ssh
        .ssh_port
        .map_or(String::new(), |port| format!(":{port}"));
    let description = format!(
        "ssh://{}{port} (daemon port {})",
        uri.host_str().unwrap_or_default(),
        ssh.daemon_port
    );
    Some(HostTarget::Ssh {
        ssh,
        password,
        description,
    })
}
