//! `ssh-transport.ts`.

use url::Url;

use super::{decode_uri_component, encode_uri_component, js_trim, DEFAULT_DAEMON_PORT};

pub const DEFAULT_SSH_DAEMON_PORT: u16 = DEFAULT_DAEMON_PORT;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SshTransportTarget {
    pub host: String,
    pub ssh_port: Option<u16>,
    pub daemon_port: u16,
}

/// A port from text, read as JavaScript's `Number` reads plain decimals.
pub fn validate_port(value: &str, label: &str) -> Result<u16, String> {
    js_trim(value)
        .parse::<f64>()
        .ok()
        .filter(|port| port.fract() == 0.0 && (1.0..=65_535.0).contains(port))
        .map(|port| port as u16)
        .ok_or_else(|| format!("{label} must be between 1 and 65535"))
}

pub fn validate_ssh_host(host: &str) -> Result<String, String> {
    let normalized = js_trim(host);
    if normalized.is_empty() {
        return Err("SSH host is required".into());
    }
    let spaced = normalized
        .chars()
        .any(|c| js_trim(c.encode_utf8(&mut [0; 4])).is_empty());
    if spaced || normalized.starts_with('-') {
        return Err("SSH host is invalid".into());
    }
    Ok(normalized.to_owned())
}

pub fn parse_ssh_transport_uri(value: &str) -> Result<SshTransportTarget, String> {
    const INVALID: &str = "Invalid SSH host URI";
    let url = Url::parse(value).map_err(|_| INVALID)?;
    if url.scheme() != "ssh"
        || url.password().is_some_and(|p| !p.is_empty())
        || !matches!(url.path(), "" | "/")
    {
        return Err(INVALID.into());
    }
    if url.fragment().is_some_and(|f| !f.is_empty()) {
        return Err("SSH host URI does not support fragments".into());
    }
    let mut daemon_ports = Vec::new();
    for (key, value) in url.query_pairs() {
        if key != "daemonPort" {
            return Err(format!("Unsupported SSH host option: {key}"));
        }
        daemon_ports.push(value);
    }
    if daemon_ports.len() > 1 {
        return Err("daemonPort may only be specified once".into());
    }
    let url_host = url.host_str().unwrap_or_default();
    let hostname = validate_ssh_host(
        url_host
            .strip_prefix('[')
            .and_then(|h| h.strip_suffix(']'))
            .unwrap_or(url_host),
    )?;
    let username = decode_uri_component(url.username()).ok_or("URI malformed")?;
    let host = validate_ssh_host(&if username.is_empty() {
        hostname
    } else {
        format!("{username}@{hostname}")
    })?;
    Ok(SshTransportTarget {
        host,
        ssh_port: url
            .port()
            .map(|port| validate_port(&port.to_string(), "SSH port"))
            .transpose()?,
        daemon_port: match daemon_ports.first() {
            None => DEFAULT_SSH_DAEMON_PORT,
            Some(port) => validate_port(port, "Daemon port")?,
        },
    })
}

fn checked_port(port: u16, label: &str) -> Result<u16, String> {
    validate_port(&port.to_string(), label)
}

/// The `ssh://` URI that [`parse_ssh_transport_uri`] reads back as this target.
pub fn serialize_ssh_transport_uri(target: &SshTransportTarget) -> Result<String, String> {
    let host = validate_ssh_host(&target.host)?;
    let (user, hostname) = host.rsplit_once('@').unwrap_or(("", &host));
    let hostname = hostname
        .strip_prefix('[')
        .and_then(|h| h.strip_suffix(']'))
        .unwrap_or(hostname);
    let ssh_port = match target.ssh_port {
        Some(port) => format!(":{}", checked_port(port, "SSH port")?),
        None => String::new(),
    };
    let daemon_port = checked_port(target.daemon_port, "Daemon port")?;
    let query = if daemon_port == DEFAULT_SSH_DAEMON_PORT {
        String::new()
    } else {
        format!("?daemonPort={daemon_port}")
    };
    let user = if user.is_empty() {
        String::new()
    } else {
        format!("{}@", encode_uri_component(user))
    };
    let hostname = if hostname.contains(':') {
        format!("[{hostname}]")
    } else {
        hostname.to_owned()
    };
    Ok(format!("ssh://{user}{hostname}{ssh_port}{query}"))
}

pub fn build_ssh_tunnel_args(target: &SshTransportTarget) -> Result<Vec<String>, String> {
    let host = validate_ssh_host(&target.host)?;
    let daemon_port = checked_port(target.daemon_port, "Daemon port")?;
    let mut args: Vec<String> = [
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=10",
        "-o",
        "ClearAllForwardings=yes",
        "-o",
        "ExitOnForwardFailure=yes",
    ]
    .map(String::from)
    .to_vec();
    if let Some(port) = target.ssh_port {
        args.push("-p".into());
        args.push(checked_port(port, "SSH port")?.to_string());
    }
    args.extend(["-W".into(), format!("127.0.0.1:{daemon_port}"), host]);
    Ok(args)
}
