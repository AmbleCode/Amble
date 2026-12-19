//! `src/git-remote.test.ts`.

use amble_protocol::logic::code::git_remote::{
    is_complete_git_remote, parse_git_remote_location, GitRemoteLocation, GitTransport,
};

fn port(url: &str) -> Option<u16> {
    parse_git_remote_location(url).unwrap().port
}

/// TS: treats supported URLs and scp-like addresses as complete remotes
#[test]
fn supported_urls_and_scp_addresses_are_complete() {
    for remote in [
        "https://github.com/owner/repo",
        "http://internal/owner/repo.git",
        "ssh://git@github.com/owner/repo",
        "git@github.com:owner/repo.git",
        "  https://github.com/owner/repo  ",
    ] {
        assert!(is_complete_git_remote(remote), "{remote}");
    }
}

/// TS: treats owner/repo shorthand as incomplete (needs a clone protocol)
#[test]
fn shorthand_is_incomplete() {
    for remote in ["owner/repo", "owner/repo.git", ""] {
        assert!(!is_complete_git_remote(remote), "{remote}");
    }
}

/// TS: rejects schemes the daemon's parser does not accept, so clients agree with the server
#[test]
fn unsupported_schemes_are_rejected() {
    for repo in [
        "git://github.com/owner/repo",
        "ftp://host/repo",
        "file:///tmp/repo",
    ] {
        assert!(!is_complete_git_remote(repo), "{repo}");
        assert_eq!(parse_git_remote_location(repo), None, "{repo}");
    }
}

/// TS: preserves an explicit non-default port from an https remote
#[test]
fn keeps_an_explicit_https_port() {
    assert_eq!(
        port("https://home-git.example.com:60443/team/repo.git"),
        Some(60443)
    );
}

/// TS: preserves a port from a plain http remote
#[test]
fn keeps_a_http_port() {
    assert_eq!(
        port("http://internal.example.com:3000/team/repo.git"),
        Some(3000)
    );
}

/// TS: omits the port for a default-port remote
#[test]
fn omits_the_default_port() {
    assert_eq!(port("https://github.com/acme/repo.git"), None);
}

/// TS: has no port for an scp-form remote
#[test]
fn scp_form_has_no_port() {
    assert_eq!(port("git@host.example.com:team/repo.git"), None);
}

/// TS: omits an explicitly written default port
#[test]
fn omits_a_written_default_port() {
    assert_eq!(
        parse_git_remote_location("ssh://git@github.com:22/acme/repo.git"),
        parse_git_remote_location("ssh://git@github.com/acme/repo.git")
    );
}

/// TS: reads a scheme remote as a URL rather than scp form
#[test]
fn reads_a_scheme_remote_as_a_url() {
    assert_eq!(
        parse_git_remote_location("ssh://git@example.com:2222/acme/repo.git"),
        Some(GitRemoteLocation {
            transport: GitTransport::Ssh,
            host: "example.com".to_owned(),
            port: Some(2222),
            path: "acme/repo".to_owned(),
        })
    );
}
