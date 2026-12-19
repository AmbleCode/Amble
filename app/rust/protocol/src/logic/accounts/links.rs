//! `internal-link.ts` and `link-classification.ts`.

use serde_json::Value;
use url::Url;

use super::{decode_uri_component, encode_uri_component, js_trim};

/// Amble builds `lyre:` links.
const BUILT_LINK_SCHEME: &str = "lyre";

/// Schemes (without the colon) that open inside the app.
const INTERNAL_LINK_SCHEMES: [&str; 5] = [
    "lyre",
    "amble",
    "amble-foundation",
    "lyre-foundation",
    "paseo",
];

pub const INTERNAL_SETTINGS_SECTION_SLUGS: [&str; 15] = [
    "account",
    "billing",
    "amble-cloud",
    "general",
    "watch",
    "hosts",
    "appearance",
    "sidebar",
    "chat",
    "shared-chats",
    "shortcuts",
    "integrations",
    "marketplace",
    "notifications",
    "about",
];

const STATIC_TOP_LEVEL_HOSTS: [&str; 4] = ["sessions", "schedules", "open-project", "new"];

/// Where an in-app link leads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InternalLinkTarget {
    Agent {
        server_id: String,
        agent_id: String,
    },
    Workspace {
        server_id: String,
        workspace_id: String,
    },
    Route {
        route: String,
    },
}

pub fn build_internal_link_route(target: &InternalLinkTarget) -> Result<String, &'static str> {
    let pair = |server: &str, resource: &str, id: &str, error| {
        let (server, id) = (js_trim(server), js_trim(id));
        if server.is_empty() || id.is_empty() {
            return Err(error);
        }
        Ok(format!(
            "/h/{}/{resource}/{}",
            encode_uri_component(server),
            encode_uri_component(id)
        ))
    };
    match target {
        InternalLinkTarget::Agent {
            server_id,
            agent_id,
        } => pair(
            server_id,
            "agent",
            agent_id,
            "Agent internal links require a server ID and agent ID.",
        ),
        InternalLinkTarget::Workspace {
            server_id,
            workspace_id,
        } => pair(
            server_id,
            "workspace",
            workspace_id,
            "Workspace internal links require a server ID and workspace ID.",
        ),
        InternalLinkTarget::Route { route } => Ok(route.clone()),
    }
}

pub fn build_internal_link(target: &InternalLinkTarget) -> Result<String, &'static str> {
    Ok(format!(
        "{BUILT_LINK_SCHEME}:/{}",
        build_internal_link_route(target)?
    ))
}

fn decode_segment(raw: &str) -> Option<String> {
    let decoded = decode_uri_component(raw)?;
    Some(js_trim(&decoded).to_owned()).filter(|segment| !segment.is_empty())
}

fn parse_host_route(segments: &[&str]) -> Option<InternalLinkTarget> {
    let [server, resource, id] = segments else {
        return None;
    };
    let server_id = decode_segment(server)?;
    let id = decode_segment(id)?;
    match *resource {
        "agent" => Some(InternalLinkTarget::Agent {
            server_id,
            agent_id: id,
        }),
        "workspace" => Some(InternalLinkTarget::Workspace {
            server_id,
            workspace_id: id,
        }),
        _ => None,
    }
}

fn parse_settings_route(segments: &[&str]) -> Option<InternalLinkTarget> {
    let route = match segments {
        [] => "/settings".to_owned(),
        [raw] => {
            let section = decode_segment(raw)?.to_lowercase();
            if !INTERNAL_SETTINGS_SECTION_SLUGS.contains(&section.as_str()) {
                return None;
            }
            format!("/settings/{section}")
        }
        _ => return None,
    };
    Some(InternalLinkTarget::Route { route })
}

/// Parses a navigable in-app URL. Pairing links, the Electron bundle origin, query or hash
/// parameters and unknown paths are never navigable.
pub fn parse_internal_link(input: &str) -> Option<InternalLinkTarget> {
    let url = Url::parse(input).ok()?;
    let plain = INTERNAL_LINK_SCHEMES.contains(&url.scheme())
        && url.username().is_empty()
        && url.password().is_none_or(str::is_empty)
        && url.port().is_none()
        && url.query().is_none_or(str::is_empty)
        && url.fragment().is_none_or(str::is_empty);
    if !plain {
        return None;
    }
    let host = url.host_str()?.to_lowercase();
    if host.is_empty() || host == "app" || host == "pair" {
        return None;
    }
    let segments: Vec<&str> = url.path().split('/').filter(|s| !s.is_empty()).collect();
    match host.as_str() {
        "h" => parse_host_route(&segments),
        "settings" => parse_settings_route(&segments),
        name if segments.is_empty() && STATIC_TOP_LEVEL_HOSTS.contains(&name) => {
            Some(InternalLinkTarget::Route {
                route: format!("/{name}"),
            })
        }
        _ => None,
    }
}

/// Whether an untyped value is a well-formed link target.
pub fn is_internal_link_target(value: &Value) -> bool {
    let filled = |key: &str| value[key].as_str().is_some_and(|s| !js_trim(s).is_empty());
    match value["kind"].as_str() {
        Some("agent") => filled("serverId") && filled("agentId"),
        Some("workspace") => filled("serverId") && filled("workspaceId"),
        Some("route") => value["route"].as_str().is_some_and(|route| {
            matches!(
                route,
                "/settings" | "/sessions" | "/schedules" | "/open-project" | "/new"
            ) || route
                .strip_prefix("/settings/")
                .is_some_and(|section| INTERNAL_SETTINGS_SECTION_SLUGS.contains(&section))
        }),
        _ => false,
    }
}

/// Schemes that are never valid external-app destinations: script and inline documents,
/// filesystems, operating system handlers that can run code, and Android component targets.
const HARD_BLOCKED_EXTERNAL_PROTOCOLS: [&str; 16] = [
    "javascript:",
    "vbscript:",
    "data:",
    "blob:",
    "about:",
    "file:",
    "smb:",
    "afp:",
    "nfs:",
    "ms-msdt:",
    "search-ms:",
    "ms-appinstaller:",
    "mhtml:",
    "intent:",
    "content:",
    "android-app:",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LinkBlockReason {
    Invalid,
    BlockedScheme,
    UnroutableInternal,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LinkClassification {
    Internal {
        url: String,
        target: InternalLinkTarget,
    },
    Web {
        protocol: String,
        url: String,
    },
    ExternalProtocol {
        protocol: String,
        url: String,
    },
    Block {
        protocol: Option<String>,
        reason: LinkBlockReason,
    },
}

pub fn is_hard_blocked_external_protocol(protocol: &str) -> bool {
    HARD_BLOCKED_EXTERNAL_PROTOCOLS.contains(&js_trim(protocol).to_lowercase().as_str())
}

/// `/^[a-z][a-z0-9+.-]*:$/`
fn is_protocol(text: &str) -> bool {
    text.strip_suffix(':').is_some_and(|scheme| {
        scheme.starts_with(|c: char| c.is_ascii_lowercase())
            && scheme.bytes().all(|b| {
                b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'+' | b'.' | b'-')
            })
    })
}

fn is_internal_protocol(protocol: &str) -> bool {
    protocol
        .strip_suffix(':')
        .is_some_and(|scheme| INTERNAL_LINK_SCHEMES.contains(&scheme))
}

/// Validates a persisted user-approved external protocol entry such as `vscode:`.
pub fn normalize_persisted_external_protocol(raw: &str) -> Option<String> {
    let protocol = js_trim(raw).to_lowercase();
    let allowed = is_protocol(&protocol)
        && !is_internal_protocol(&protocol)
        && !matches!(protocol.as_str(), "http:" | "https:")
        && !HARD_BLOCKED_EXTERNAL_PROTOCOLS.contains(&protocol.as_str());
    allowed.then_some(protocol)
}

/// The one URL classifier for desktop, web and mobile. `None` stands for any non-string.
pub fn classify_link(raw_url: Option<&str>) -> LinkClassification {
    let invalid = LinkClassification::Block {
        protocol: None,
        reason: LinkBlockReason::Invalid,
    };
    let Some(raw_url) = raw_url else {
        return invalid;
    };
    let Ok(parsed) = Url::parse(raw_url) else {
        return invalid;
    };
    let protocol = format!("{}:", parsed.scheme());
    // A one-letter scheme is a Windows drive, a file on this computer and not a link.
    if protocol.len() <= 2 || !is_protocol(&protocol) {
        return invalid;
    }
    let block = |reason| LinkClassification::Block {
        protocol: Some(protocol.clone()),
        reason,
    };
    let url = parsed.as_str().to_owned();
    if is_internal_protocol(&protocol) {
        return match parse_internal_link(raw_url) {
            Some(target) => LinkClassification::Internal { url, target },
            None => block(LinkBlockReason::UnroutableInternal),
        };
    }
    if matches!(protocol.as_str(), "http:" | "https:") {
        return LinkClassification::Web { protocol, url };
    }
    if HARD_BLOCKED_EXTERNAL_PROTOCOLS.contains(&protocol.as_str()) {
        return block(LinkBlockReason::BlockedScheme);
    }
    LinkClassification::ExternalProtocol { protocol, url }
}
