//! Counterpart of `daemon_endpoints` tests.

use amble_protocol::logic::devices::connect::endpoints::*;
use serde_json::json;
use url::Url;

fn connection(host: &str, port: u16, is_ipv6: bool, use_tls: bool) -> ConnectionUri {
    ConnectionUri {
        host: host.into(),
        port,
        is_ipv6,
        use_tls,
        password: None,
    }
}

fn round_trips(uri: &str, expected: ConnectionUri) {
    let parsed = parse_connection_uri(uri).expect("valid uri");
    assert_eq!(parsed, expected);
    assert_eq!(serialize_connection_uri(&parsed).as_deref(), Ok(uri));
}

#[track_caller]
fn assert_throws<T: std::fmt::Debug>(result: Result<T, String>, message: &str) {
    let error = result.expect_err("expected an error");
    assert!(error.contains(message), "{error}");
}

#[test]
fn round_trips_a_tcp_host_and_port() {
    round_trips(
        "tcp://localhost:6767",
        connection("localhost", 6767, false, false),
    );
}

#[test]
fn round_trips_an_ssl_enabled_tcp_host_and_port() {
    round_trips(
        "tcp://example.com:443?ssl=true",
        connection("example.com", 443, false, true),
    );
}

#[test]
fn round_trips_an_ipv6_host() {
    round_trips(
        "tcp://[::1]:6767?ssl=true",
        connection("::1", 6767, true, true),
    );
}

#[test]
fn rejects_a_missing_port() {
    assert_throws(
        parse_connection_uri("tcp://localhost"),
        "Connection URI port is required",
    );
}

#[test]
fn rejects_an_invalid_scheme() {
    assert_throws(
        parse_connection_uri("http://localhost:6767"),
        "Connection URI protocol must be tcp:",
    );
}

#[test]
fn parses_password_without_including_it_in_the_public_serializer() {
    let parsed = parse_connection_uri("tcp://localhost:6767?ssl=true&password=secret").unwrap();
    assert_eq!(
        parsed,
        ConnectionUri {
            password: Some("secret".into()),
            ..connection("localhost", 6767, false, true)
        }
    );
    assert_eq!(
        serialize_connection_uri(&parsed).as_deref(),
        Ok("tcp://localhost:6767?ssl=true")
    );
    assert_eq!(
        serialize_connection_uri_for_storage(&parsed).as_deref(),
        Ok("tcp://localhost:6767?ssl=true&password=secret")
    );
}

#[test]
fn rejects_userinfo_passwords() {
    assert_throws(
        parse_connection_uri("tcp://:secret@localhost:6767?ssl=true"),
        "Connection URI userinfo is not supported",
    );
}

#[test]
fn uses_ws_for_port_443_when_tls_is_disabled() {
    assert_eq!(
        build_daemon_web_socket_url("example.com:443", false).as_deref(),
        Ok("ws://example.com:443/ws")
    );
}

#[test]
fn uses_wss_for_non_443_ports_when_tls_is_enabled() {
    assert_eq!(
        build_daemon_web_socket_url("example.com:6767", true).as_deref(),
        Ok("wss://example.com:6767/ws")
    );
}

fn relay(endpoint: &'static str, use_tls: bool, role: &'static str) -> RelayWebSocketUrl<'static> {
    RelayWebSocketUrl {
        endpoint,
        use_tls,
        server_id: "srv_test",
        role,
        ..RelayWebSocketUrl::default()
    }
}

fn built(params: &RelayWebSocketUrl) -> Url {
    Url::parse(&build_relay_web_socket_url(params).expect("valid")).expect("url")
}

fn param(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

const HOSTED: &str = "relay.lyrestudio.net:443";

#[test]
fn defaults_relay_urls_to_v2() {
    let url = built(&relay(HOSTED, true, "client"));
    assert_eq!(
        param(&url, "v").as_deref(),
        Some(CURRENT_RELAY_PROTOCOL_VERSION)
    );
    assert_eq!(param(&url, "connectionId"), None);
}

#[test]
fn includes_connection_id_when_provided_server_data_sockets() {
    let url = built(&RelayWebSocketUrl {
        connection_id: Some("conn_abc123"),
        ..relay(HOSTED, true, "server")
    });
    assert_eq!(param(&url, "connectionId").as_deref(), Some("conn_abc123"));
}

#[test]
fn allows_explicitly_requesting_v1_relay_urls() {
    let url = built(&RelayWebSocketUrl {
        version: Some(json!("1")),
        ..relay(HOSTED, true, "server")
    });
    assert_eq!(param(&url, "v").as_deref(), Some("1"));
}

#[test]
fn normalizes_numeric_relay_versions() {
    assert_eq!(normalize_relay_protocol_version(&json!(2)), Ok("2"));
    assert_eq!(normalize_relay_protocol_version(&json!(1)), Ok("1"));
}

#[test]
fn rejects_unsupported_relay_versions() {
    assert_throws(
        normalize_relay_protocol_version(&json!("3")),
        "Relay version must be \"1\" or \"2\"",
    );
}

#[test]
fn relay_uses_ws_for_port_443_when_tls_is_disabled() {
    assert_eq!(built(&relay(HOSTED, false, "client")).scheme(), "ws");
}

#[test]
fn relay_uses_wss_for_non_443_ports_when_tls_is_enabled() {
    let url = built(&relay("relay.lyrestudio.net:6767", true, "client"));
    assert_eq!(url.scheme(), "wss");
}

#[test]
fn round_trips_ipv6_relay_endpoints_with_tls_enabled() {
    let ws_url = build_relay_web_socket_url(&relay("[::1]:443", true, "client")).unwrap();
    assert_eq!(Url::parse(&ws_url).unwrap().scheme(), "wss");
    assert_eq!(
        extract_host_port_from_web_socket_url(&ws_url).as_deref(),
        Ok("[::1]:443")
    );
}

#[test]
fn returns_true_for_the_hosted_paseo_relay_on_port_443() {
    assert!(should_use_tls_for_default_hosted_relay(HOSTED));
}

#[test]
fn returns_true_for_any_self_hosted_relay_on_port_443() {
    assert!(should_use_tls_for_default_hosted_relay(
        "relay.example.com:443"
    ));
}

#[test]
fn returns_true_for_an_ipv6_relay_on_port_443() {
    assert!(should_use_tls_for_default_hosted_relay("[::1]:443"));
}

#[test]
fn returns_false_for_a_relay_on_a_non_443_port() {
    assert!(!should_use_tls_for_default_hosted_relay(
        "relay.example.com:8080"
    ));
}

#[test]
fn returns_false_for_malformed_endpoints() {
    assert!(!should_use_tls_for_default_hosted_relay("not-an-endpoint"));
}

fn relay_parts(
    key: &str,
    endpoint: &str,
    protected: bool,
    password: Option<&str>,
) -> RelayConnectionUri {
    RelayConnectionUri {
        offer: RelayOffer {
            server_id: "srv_test".into(),
            daemon_public_key_b64: key.into(),
            endpoint: endpoint.into(),
            use_tls: true,
            protected,
        },
        password: password.map(str::to_owned),
    }
}

/// `encodeURIComponent` for the ASCII URI this test wraps.
fn encode_component(text: &str) -> String {
    text.bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
                char::from(b).to_string()
            } else {
                format!("%{b:02X}")
            }
        })
        .collect()
}

#[test]
fn round_trips_the_offer_and_password_through_a_direct_uri_and_connect_wrapper() {
    let parts = relay_parts("abc+/=", "relay.paseo.sh:443", false, Some("two words"));
    let uri = serialize_relay_connection_uri(&parts).unwrap();
    assert_eq!(parse_relay_connection_uri(&uri), Ok(parts.clone()));
    let wrapped = format!("https://app.paseo.sh/#connect={}", encode_component(&uri));
    assert_eq!(parse_relay_connection_uri(&wrapped), Ok(parts));
}

#[test]
fn round_trips_a_protected_minimum_security_mode() {
    let parts = relay_parts("key", "relay.example.com:443", true, None);
    let uri = serialize_relay_connection_uri(&parts).unwrap();
    let url = Url::parse(&uri).unwrap();
    assert_eq!(param(&url, "security").as_deref(), Some("protected"));
    assert!(parse_relay_connection_uri(&uri).unwrap().offer.protected);
}

#[test]
fn omits_the_security_parameter_when_the_offer_has_no_minimum() {
    let parts = relay_parts("key", "relay.example.com:443", false, None);
    let uri = serialize_relay_connection_uri(&parts).unwrap();
    assert_eq!(param(&Url::parse(&uri).unwrap(), "security"), None);
    assert!(!parse_relay_connection_uri(&uri).unwrap().offer.protected);
}

#[test]
fn rejects_an_unknown_security_mode_instead_of_silently_downgrading() {
    assert_throws(
        parse_relay_connection_uri("relay://relay.example.com:443/srv_test?key=k&security=legacy"),
        "unsupported security mode",
    );
}
