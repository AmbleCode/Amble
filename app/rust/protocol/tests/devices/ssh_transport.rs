//! Counterpart of `ssh-transport.test.ts`.

use amble_protocol::logic::devices::transport::ssh::*;

fn target(host: &str, ssh_port: Option<i64>, daemon_port: i64) -> SshTransportTarget {
    SshTransportTarget {
        host: host.into(),
        ssh_port,
        daemon_port,
    }
}

#[test]
fn parses_ssh_targets_with_ambles_default_daemon_port() {
    assert_eq!(
        parse_ssh_transport_uri("ssh://deploy@example.com:2222"),
        Ok(target("deploy@example.com", Some(2222), 6777))
    );
}

#[test]
fn accepts_an_explicit_remote_daemon_port() {
    assert_eq!(
        parse_ssh_transport_uri("ssh://build-box?daemonPort=7777"),
        Ok(target("build-box", None, 7777))
    );
}

#[test]
fn passes_ipv6_hosts_to_openssh_without_uri_brackets() {
    assert_eq!(
        parse_ssh_transport_uri("ssh://deploy@[2001:db8::1]:2222"),
        Ok(target("deploy@2001:db8::1", Some(2222), 6777))
    );
}

#[test]
fn rejects_invalid_targets() {
    for value in [
        "http://build-box",
        "ssh://build-box/path",
        "ssh://build-box?unknown=true",
        "ssh://build-box?daemonPort=0",
        "ssh://user:secret@build-box",
    ] {
        assert!(parse_ssh_transport_uri(value).is_err(), "{value}");
    }
}

#[test]
fn builds_a_non_interactive_stdio_tunnel_and_preserves_ssh_config() {
    let args = build_ssh_tunnel_args(&target("deploy@build-box", Some(2222), 7777)).expect("valid");
    assert_eq!(
        args,
        [
            "-T",
            "-o",
            "BatchMode=yes",
            "-o",
            "ConnectTimeout=10",
            "-o",
            "ClearAllForwardings=yes",
            "-o",
            "ExitOnForwardFailure=yes",
            "-p",
            "2222",
            "-W",
            "127.0.0.1:7777",
            "deploy@build-box",
        ]
    );
}

#[test]
fn rejects_unsafe_ssh_hosts() {
    for host in ["", "-oProxyCommand=bad", "bad host"] {
        assert!(validate_ssh_host(host).is_err(), "{host:?}");
    }
}

#[test]
fn serializes_targets_and_parses_them_back() {
    let rows = [
        (target("build-box", None, 6777), "ssh://build-box"),
        (
            target("deploy@example.com", Some(2222), 7777),
            "ssh://deploy@example.com:2222?daemonPort=7777",
        ),
        (target("::1", Some(2222), 6777), "ssh://[::1]:2222"),
        (target("[::1]", Some(2222), 6777), "ssh://[::1]:2222"),
        (
            target("me@[::1]", None, 7000),
            "ssh://me@[::1]?daemonPort=7000",
        ),
        (target("me@fe80::1", None, 6777), "ssh://me@[fe80::1]"),
        (
            target("first.last+ci@box", None, 6777),
            "ssh://first.last%2Bci@box",
        ),
    ];
    for (input, uri) in rows {
        assert_eq!(
            serialize_ssh_transport_uri((&input).into()).as_deref(),
            Ok(uri)
        );
        let parsed = parse_ssh_transport_uri(uri).expect(uri);
        assert_eq!(
            serialize_ssh_transport_uri((&parsed).into()).as_deref(),
            Ok(uri)
        );
        assert_eq!(parsed.ssh_port, input.ssh_port, "{uri}");
        assert_eq!(parsed.daemon_port, input.daemon_port, "{uri}");
    }
}
