//! `src/plugin-source-reference.ts`: what a plugin source typed by a person names.

use super::js::is_space;
use super::plugin_registry::parse_plugin_registry_reference;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PluginSourceKind {
    Directory,
    Managed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginSourceReference {
    pub kind: PluginSourceKind,
    pub source: String,
    pub plugin_path: Option<String>,
}

/// `parsePluginSourceReference`. `Err` where TypeScript throws on an unparsable registry host.
pub fn parse_plugin_source_reference(reference: &str) -> Result<PluginSourceReference, String> {
    let prefix = ["npm:", "github:", "git:"]
        .into_iter()
        .find(|prefix| {
            reference.starts_with(prefix)
                && (*prefix != "git:" || !reference[prefix.len()..].starts_with("//"))
        })
        .unwrap_or("");
    let (source, plugin_path) = split_plugin_path(&reference[prefix.len()..], prefix != "npm:");
    let plugin_path = plugin_path.map(str::to_owned);
    if prefix.is_empty() && is_directory_shape(source) {
        return Ok(PluginSourceReference {
            kind: PluginSourceKind::Directory,
            source: source.to_owned(),
            plugin_path,
        });
    }
    if parse_plugin_registry_reference(reference, None)?.is_some() {
        return Ok(PluginSourceReference {
            kind: PluginSourceKind::Managed,
            source: reference.to_owned(),
            plugin_path: None,
        });
    }
    Ok(PluginSourceReference {
        kind: PluginSourceKind::Managed,
        source: format!("{prefix}{source}"),
        plugin_path,
    })
}

/// `^(\.\.?(?:[/\\]|$)|\/|~|[A-Za-z]:[/\\]|\\\\)`.
fn is_directory_shape(source: &str) -> bool {
    let dotted = source
        .strip_prefix("..")
        .or_else(|| source.strip_prefix('.'))
        .is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '\\']));
    let bytes = source.as_bytes();
    let drive = bytes.len() > 2
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && matches!(bytes[2], b'/' | b'\\');
    dotted || drive || source.starts_with(['/', '~']) || source.starts_with("\\\\")
}

fn split_plugin_path(reference: &str, scp: bool) -> (&str, Option<&str>) {
    let whole = (reference, None);
    let Some(separator) = reference.rfind(':') else {
        return whole;
    };
    let plugin_path = &reference[separator + 1..];
    if !is_portable_relative_plugin_path(plugin_path) {
        return whole;
    }
    if let Some(scheme) = reference.find("://") {
        let path_start = reference[scheme + 3..].find('/').map(|at| scheme + 3 + at);
        if path_start.is_none_or(|start| separator < start) {
            return whole;
        }
    } else if scp && scp_separator(reference) == Some(separator) {
        return whole;
    }
    (&reference[..separator], Some(plugin_path))
}

/// Where the `:` of a leading `user@host:` is.
fn scp_separator(reference: &str) -> Option<usize> {
    let (user, rest) = reference.split_once('@')?;
    if user.is_empty() || user.contains(|c| c == '/' || is_space(c)) {
        return None;
    }
    let end = rest.find(|c| c == ':' || is_space(c))?;
    (end > 0 && rest[end..].starts_with(':')).then_some(user.len() + 1 + end)
}

fn is_portable_relative_plugin_path(path: &str) -> bool {
    // A colon covers TypeScript's drive-letter test as well.
    path == "."
        || (!path.contains(':')
            && path
                .split(['/', '\\'])
                .all(|part| !part.is_empty() && part != "." && part != ".."))
}
