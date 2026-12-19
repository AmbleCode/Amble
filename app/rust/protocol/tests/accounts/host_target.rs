use amble_protocol::logic::accounts::{
    local_listen_of_host_target, parse_host_target, HostTarget, SshTransportTarget,
};
use serde_json::json;

fn parsed(connection: &str) -> HostTarget {
    parse_host_target(connection).unwrap_or_else(|error| panic!("{connection}: {error}"))
}

#[track_caller]
fn refused(connection: &str) {
    let error = parse_host_target(connection).expect_err(connection);
    assert!(error.contains("Invalid host connection"), "{error}");
}

#[test]
fn the_shared_connector_accepts_every_form_and_exposes_only_safe_display_text() {
    for (connection, description) in [
        ("127.0.0.1:6767", "tcp://127.0.0.1:6767"),
        ("4321", "tcp://127.0.0.1:4321"),
        ("[::1]:4321", "tcp://[::1]:4321"),
        ("unix:///tmp/paseo.sock", "unix:///tmp/paseo.sock"),
        ("pipe://\\\\.\\pipe\\paseo", "pipe://\\\\.\\pipe\\paseo"),
        ("wss://example.com/custom?token=secret", "wss://example.com"),
        (
            "tcp://example.com:6767?password=secret",
            "tcp://example.com:6767",
        ),
    ] {
        assert_eq!(
            parsed(connection).description(),
            description,
            "{connection}"
        );
    }
}

#[test]
fn ssh_daemon_credentials_are_separate_from_authentication_and_not_displayed() {
    assert_eq!(
        parsed("ssh://deploy@build-box:2222?daemonPort=7777&password=secret"),
        HostTarget::Ssh {
            ssh: SshTransportTarget {
                host: "deploy@build-box".into(),
                ssh_port: Some(2222),
                daemon_port: 7777,
            },
            password: Some("secret".into()),
            description: "ssh://build-box:2222 (daemon port 7777)".into(),
        }
    );
}

#[test]
fn invalid_target_syntax_is_rejected_without_echoing_it() {
    for connection in [
        "",
        "ssh://-bad",
        "ssh://user:secret@host",
        "ssh://host?unknown=secret",
        "unix://",
        "tcp://host:0",
        "C:\\Users\\socket",
        "alice:example-secret@localhost:6767",
        "not-a-scheme://localhost:6767",
        "localhost/path:6767",
        "localhost?password=example-secret:6767",
        "localhost#example-secret:6767",
        "tcp://localhost/path:6767",
        "relay://alice:example-secret@localhost:6767/server?key=private",
    ] {
        let error = parse_host_target(connection).expect_err(connection);
        assert!(error.contains("Invalid host connection"), "{error}");
        assert!(!error.contains("secret"), "{error}");
    }
}

#[test]
fn ssh_aliases_and_dns_names_retain_their_connection_semantics() {
    assert_eq!(
        parsed("build-box.example.:6767").description(),
        "tcp://build-box.example.:6767"
    );
    match parsed("ssh://deploy@my_ssh-alias") {
        HostTarget::Ssh { ssh, .. } => assert_eq!(ssh.host, "deploy@my_ssh-alias"),
        other => panic!("{other:?}"),
    }
}

#[test]
fn encoded_ssh_usernames_cannot_leak_into_the_target_description() {
    assert_eq!(
        parsed("ssh://alice%3Aexample-secret@my-alias").description(),
        "ssh://my-alias (daemon port 6777)"
    );
}

fn base64_url(bytes: &[u8]) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let mut block = [0; 4];
        block[1..=chunk.len()].copy_from_slice(chunk);
        let bits = u32::from_be_bytes(block);
        for at in 0..=chunk.len() {
            out.push(ALPHABET[(bits >> (18 - 6 * at) & 63) as usize] as char);
        }
    }
    out
}

#[test]
fn pairing_offers_cannot_publish_a_credential_bearing_or_malformed_relay_authority() {
    let url = |endpoint: &str| {
        let offer = json!({
            "v": 2,
            "serverId": "srv_test",
            "daemonPublicKeyB64": "private-key",
            "relay": { "endpoint": endpoint, "useTls": false },
        });
        format!(
            "https://app.paseo.sh/#offer={}",
            base64_url(offer.to_string().as_bytes())
        )
    };
    // The same offer with a plain authority is read, so the refusals are about the endpoint.
    parsed(&url("localhost:6767"));
    for endpoint in [
        "alice:example-secret@localhost:6767",
        "localhost/path:6767",
        "localhost?token=example-secret:6767",
    ] {
        refused(&url(endpoint));
    }
}

#[test]
fn a_daemon_on_this_machine_records_its_listen_address() {
    for (connection, listen) in [
        ("127.0.0.1:6767", "127.0.0.1:6767"),
        ("4321", "127.0.0.1:4321"),
        ("tcp://[::1]:4321?password=secret", "[::1]:4321"),
        ("tcp://example.com:6767?ssl=true", "example.com:6767"),
        ("ws://localhost:6767/ws", "localhost:6767"),
        ("wss://example.com/ws", "example.com:443"),
        ("unix:///tmp/paseo.sock", "unix:///tmp/paseo.sock"),
        ("/tmp/paseo.sock", "unix:///tmp/paseo.sock"),
        ("~/paseo.sock", "unix://~/paseo.sock"),
        ("pipe://\\\\.\\pipe\\paseo", "pipe://\\\\.\\pipe\\paseo"),
        ("\\\\.\\pipe\\paseo", "pipe://\\\\.\\pipe\\paseo"),
    ] {
        assert_eq!(
            local_listen_of_host_target(&parsed(connection)).as_deref(),
            Some(listen),
            "{connection}"
        );
    }
}

#[test]
fn ssh_and_relay_targets_do_not_dial_a_listen_address_directly() {
    for connection in [
        "ssh://box?daemonPort=7000",
        "relay://relay.example.test:443/srv_test?key=public-key",
    ] {
        assert_eq!(
            local_listen_of_host_target(&parsed(connection)),
            None,
            "{connection}"
        );
    }
}
