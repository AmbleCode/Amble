//! `ssh-transport.ts`.

use url::Url;

use crate::logic::devices::js::decode_uri_component;

pub const DEFAULT_SSH_DAEMON_PORT: i64 = 6777;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SshTransportTarget {
    pub host: String,
    pub ssh_port: Option<i64>,
    pub daemon_port: i64,
}

/// What `serializeSshTransportUri` takes: the daemon port may be left out.
#[derive(Debug, Clone, Copy)]
pub struct SshUriTarget<'a> {
    pub host: &'a str,
    pub ssh_port: Option<i64>,
    pub daemon_port: Option<i64>,
}

impl<'a> From<&'a SshTransportTarget> for SshUriTarget<'a> {
    fn from(target: &'a SshTransportTarget) -> Self {
        Self {
            host: &target.host,
            ssh_port: target.ssh_port,
            daemon_port: Some(target.daemon_port),
        }
    }
}

/// `validatePort` of a number.
pub fn validate_port(value: f64, label: &str) -> Result<i64, String> {
    if value.fract() != 0.0 || !(1.0..=65535.0).contains(&value) {
        return Err(format!("{label} must be between 1 and 65535"));
    }
    Ok(value as i64)
}

/// `validatePort` of a string.
pub fn validate_port_text(value: &str, label: &str) -> Result<i64, String> {
    validate_port(string_to_number(value), label)
}

/// ECMAScript white space and line terminators, as `trim` and `\s` see them.
fn is_js_space(character: char) -> bool {
    matches!(
        character,
        '\t'..='\r'
            | ' '
            | '\u{a0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200a}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202f}'
            | '\u{205f}'
            | '\u{3000}'
            | '\u{feff}'
    )
}

/// `Number(text)`.
fn string_to_number(text: &str) -> f64 {
    let text = text.trim_matches(is_js_space);
    if text.is_empty() {
        return 0.0;
    }
    for (prefix, radix) in [("0x", 16), ("0o", 8), ("0b", 2)] {
        if text
            .get(..2)
            .is_some_and(|head| head.eq_ignore_ascii_case(prefix))
        {
            let digits = &text[2..];
            if digits.is_empty() {
                return f64::NAN;
            }
            return digits.chars().fold(0.0, |total, digit| {
                digit.to_digit(radix).map_or(f64::NAN, |digit| {
                    total * f64::from(radix) + f64::from(digit)
                })
            });
        }
    }
    let unsigned = text.strip_prefix(['+', '-']).unwrap_or(text);
    // Rust also reads "inf" and "nan", which JavaScript does not.
    let decimal = unsigned
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '.' | 'e' | 'E' | '+' | '-'));
    if decimal || unsigned == "Infinity" {
        text.parse().unwrap_or(f64::NAN)
    } else {
        f64::NAN
    }
}

pub fn validate_ssh_host(host: &str) -> Result<String, String> {
    let normalized = host.trim_matches(is_js_space);
    if normalized.is_empty() {
        return Err("SSH host is required".to_owned());
    }
    if normalized.contains(is_js_space) || normalized.starts_with('-') {
        return Err("SSH host is invalid".to_owned());
    }
    Ok(normalized.to_owned())
}

pub fn parse_ssh_transport_uri(value: &str) -> Result<SshTransportTarget, String> {
    let invalid = || "Invalid SSH host URI".to_owned();
    let url = Url::parse(value).map_err(|_| invalid())?;
    if url.scheme() != "ssh"
        || url.password().is_some_and(|password| !password.is_empty())
        || !matches!(url.path(), "" | "/")
    {
        return Err(invalid());
    }
    if url.fragment().is_some_and(|fragment| !fragment.is_empty()) {
        return Err("SSH host URI does not support fragments".to_owned());
    }
    let mut daemon_ports = Vec::new();
    for (key, value) in url.query_pairs() {
        if key != "daemonPort" {
            return Err(format!("Unsupported SSH host option: {key}"));
        }
        daemon_ports.push(value);
    }
    if daemon_ports.len() > 1 {
        return Err("daemonPort may only be specified once".to_owned());
    }
    let url_hostname = url.host_str().unwrap_or("");
    let hostname = validate_ssh_host(
        url_hostname
            .strip_prefix('[')
            .and_then(|inner| inner.strip_suffix(']'))
            .unwrap_or(url_hostname),
    )?;
    let username = decode_uri_component(url.username()).ok_or("URI malformed")?;
    let host = if username.is_empty() {
        validate_ssh_host(&hostname)?
    } else {
        validate_ssh_host(&format!("{username}@{hostname}"))?
    };
    let ssh_port = url
        .port()
        .map(|port| validate_port(f64::from(port), "SSH port"))
        .transpose()?;
    let daemon_port = match daemon_ports.first() {
        None => DEFAULT_SSH_DAEMON_PORT,
        Some(port) => validate_port_text(port, "Daemon port")?,
    };
    Ok(SshTransportTarget {
        host,
        ssh_port,
        daemon_port,
    })
}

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

fn port(value: i64, label: &str) -> Result<i64, String> {
    validate_port(value as f64, label)
}

/// The `ssh://` URI that [`parse_ssh_transport_uri`] reads back as this target.
pub fn serialize_ssh_transport_uri(target: SshUriTarget<'_>) -> Result<String, String> {
    let host = validate_ssh_host(target.host)?;
    let (user, hostname) = host.rsplit_once('@').unwrap_or(("", &host));
    let hostname = hostname
        .strip_prefix('[')
        .and_then(|inner| inner.strip_suffix(']'))
        .unwrap_or(hostname);
    let ssh_port = match target.ssh_port {
        None => String::new(),
        Some(value) => format!(":{}", port(value, "SSH port")?),
    };
    let daemon_port = match target.daemon_port {
        None => DEFAULT_SSH_DAEMON_PORT,
        Some(value) => port(value, "Daemon port")?,
    };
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
    let daemon_port = port(target.daemon_port, "Daemon port")?;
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
    .map(str::to_owned)
    .to_vec();
    if let Some(value) = target.ssh_port {
        args.push("-p".to_owned());
        args.push(port(value, "SSH port")?.to_string());
    }
    args.push("-W".to_owned());
    args.push(format!("127.0.0.1:{daemon_port}"));
    args.push(host);
    Ok(args)
}
