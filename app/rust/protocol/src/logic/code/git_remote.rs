//! `src/git-remote.ts`: where a git remote points.

use url::Url;

use super::js::trim;

/// The `cloudHosts` of GitHub in `src/forge-manifest.ts`.
const GITHUB_HOSTS: [&str; 2] = ["github.com", "ssh.github.com"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GitTransport {
    Scp,
    Ssh,
    Http,
    Https,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitRemoteLocation {
    pub transport: GitTransport,
    pub host: String,
    /// Explicit non-default port; `None` for a default-port or scp-form remote.
    pub port: Option<u16>,
    pub path: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitHubRemoteIdentity {
    pub owner: String,
    pub name: String,
    pub repo: String,
}

pub fn parse_github_remote_url(remote_url: &str) -> Option<GitHubRemoteIdentity> {
    let location = parse_git_remote_location(remote_url)?;
    is_github_host(&location.host)
        .then(|| parse_github_remote_identity(&location.path))
        .flatten()
}

/// Whether `repo` is already a complete git remote rather than `owner/repo` shorthand.
pub fn is_complete_git_remote(repo: &str) -> bool {
    parse_git_remote_location(repo).is_some()
}

pub fn parse_git_remote_location(remote_url: &str) -> Option<GitRemoteLocation> {
    let trimmed = trim(remote_url);
    if trimmed.is_empty() {
        return None;
    }
    // scp form has no scheme.
    if let Some((host, path)) = scp_parts(trimmed) {
        let host = normalize_host(host);
        let path = normalize_remote_path(path)?;
        return is_valid_remote_host(&host).then_some(GitRemoteLocation {
            transport: GitTransport::Scp,
            host,
            port: None,
            path,
        });
    }
    let parsed = Url::parse(trimmed).ok()?;
    let (transport, default_port) = match parsed.scheme() {
        "https" => (GitTransport::Https, 443),
        "http" => (GitTransport::Http, 80),
        "ssh" => (GitTransport::Ssh, 22),
        _ => return None,
    };
    let host = normalize_host(parsed.host_str().unwrap_or_default());
    let path = normalize_remote_path(&decode_uri_component(parsed.path())?)?;
    // URL already validates bracketed IPv6 literals.
    if !host.starts_with('[') && !is_valid_remote_host(&host) {
        return None;
    }
    let port = parsed.port().filter(|port| *port != default_port);
    Some(GitRemoteLocation {
        transport,
        host,
        port,
        path,
    })
}

/// `^[^@]+@([^:]+):(.+)$`, for a remote without `://`.
fn scp_parts(remote: &str) -> Option<(&str, &str)> {
    if remote.contains("://") {
        return None;
    }
    let (user, rest) = remote.split_once('@')?;
    let (host, path) = rest.split_once(':')?;
    let one_line = !path.contains(['\n', '\r', '\u{2028}', '\u{2029}']);
    (!user.is_empty() && !host.is_empty() && !path.is_empty() && one_line).then_some((host, path))
}

/// `decodeURIComponent`; `None` where it throws.
fn decode_uri_component(text: &str) -> Option<String> {
    let mut bytes = text.bytes();
    let mut decoded = Vec::with_capacity(text.len());
    while let Some(byte) = bytes.next() {
        if byte != b'%' {
            decoded.push(byte);
            continue;
        }
        let high = char::from(bytes.next()?).to_digit(16)?;
        let low = char::from(bytes.next()?).to_digit(16)?;
        decoded.push(u8::try_from(high * 16 + low).ok()?);
    }
    String::from_utf8(decoded).ok()
}

pub fn parse_github_remote_identity(path: &str) -> Option<GitHubRemoteIdentity> {
    let mut segments = path.split('/').filter(|segment| !segment.is_empty());
    let (owner, name) = (segments.next()?, segments.next()?);
    segments.next().is_none().then(|| GitHubRemoteIdentity {
        owner: owner.to_owned(),
        name: name.to_owned(),
        repo: format!("{owner}/{name}"),
    })
}

pub fn is_github_host(host: &str) -> bool {
    GITHUB_HOSTS.contains(&host)
}

pub fn normalize_host(host: &str) -> String {
    trim(host).trim_end_matches('.').to_lowercase()
}

fn normalize_remote_path(path: &str) -> Option<String> {
    let normalized = trim(path).trim_matches('/');
    let normalized = normalized.strip_suffix(".git").unwrap_or(normalized);
    (!normalized.is_empty()).then(|| normalized.to_owned())
}

/// `^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$`.
fn is_valid_remote_host(host: &str) -> bool {
    let edge = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit();
    host.starts_with(edge)
        && host.ends_with(edge)
        && host
            .chars()
            .all(|c| edge(c) || matches!(c, '.' | '_' | '-'))
}
