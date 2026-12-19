//! `path-utils.ts`.

use std::sync::LazyLock;

use fancy_regex::{Captures, Regex};

use super::{decode_uri_component, js_trim};

/// `file_path` relative to `cwd` when it is inside it.
pub fn strip_cwd_prefix(file_path: &str, cwd: Option<&str>) -> String {
    let Some(cwd) = cwd.filter(|cwd| !cwd.is_empty() && !file_path.is_empty()) else {
        return file_path.to_owned();
    };
    let cwd = cwd.replace('\\', "/");
    let cwd = cwd.trim_end_matches('/');
    let path = file_path.replace('\\', "/");
    if let Some(rest) = path
        .strip_prefix(cwd)
        .and_then(|rest| rest.strip_prefix('/'))
    {
        return rest.to_owned();
    }
    if path == cwd {
        return ".".to_owned();
    }
    file_path.to_owned()
}

fn pattern(text: &str) -> Regex {
    Regex::new(text).expect("pattern")
}

static EXTENDED_LOCAL_DRIVE_PATH: LazyLock<Regex> =
    LazyLock::new(|| pattern(r"^[\\/]{2}\?[\\/]([A-Za-z]:[\\/].*)$"));
static EXTENDED_UNC_PATH: LazyLock<Regex> = LazyLock::new(|| {
    pattern(r"^[\\/]{2}\?[\\/][Uu][Nn][Cc][\\/]([^\\/]+)[\\/]([^\\/]+)(?:[\\/](.*))?$")
});
static UNC_PATH: LazyLock<Regex> =
    LazyLock::new(|| pattern(r"^[\\/]{2}([^\\/]+)[\\/]([^\\/]+)(?:[\\/](.*))?$"));
static DRIVE_URI_PATH: LazyLock<Regex> = LazyLock::new(|| pattern(r"^/([A-Za-z]:[\\/].*)$"));

fn captures<'t>(regex: &Regex, text: &'t str) -> Option<Captures<'t>> {
    regex.captures(text).ok().flatten()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UncPath {
    pub host: String,
    pub share: String,
    pub segments: Vec<String>,
    pub canonical: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LocalImagePath {
    Drive(String),
    Posix(String),
    Relative(String),
    Unc(UncPath),
}

pub fn parse_unc_path(value: &str) -> Option<UncPath> {
    if captures(&EXTENDED_LOCAL_DRIVE_PATH, value).is_some() {
        return None;
    }
    let found = captures(&EXTENDED_UNC_PATH, value).or_else(|| captures(&UNC_PATH, value))?;
    let host = found.get(1)?.as_str();
    let share = found.get(2)?.as_str();
    let rest = found.get(3).map_or("", |rest| rest.as_str());
    if host == "." || host == "?" {
        return None;
    }
    let mut segments: Vec<String> = Vec::new();
    for segment in rest.split(['\\', '/']) {
        match segment {
            "" | "." => {}
            ".." => {
                segments.pop()?;
            }
            _ => segments.push(segment.to_owned()),
        }
    }
    let mut canonical = format!("\\\\{host}\\{share}");
    for segment in &segments {
        canonical.push('\\');
        canonical.push_str(segment);
    }
    Some(UncPath {
        host: host.to_owned(),
        share: share.to_owned(),
        segments,
        canonical,
    })
}

pub fn is_unc_path_within_root(candidate: &UncPath, workspace_root: Option<&str>) -> bool {
    let Some(root) = workspace_root.and_then(|root| parse_unc_path(js_trim(root))) else {
        return false;
    };
    let same = |a: &str, b: &str| a.to_lowercase() == b.to_lowercase();
    same(&candidate.host, &root.host)
        && same(&candidate.share, &root.share)
        && candidate.segments.len() >= root.segments.len()
        && root
            .segments
            .iter()
            .zip(&candidate.segments)
            .all(|(a, b)| same(a, b))
}

pub fn relative_unc_path(candidate: &UncPath, workspace_root: &str) -> Option<String> {
    if !is_unc_path_within_root(candidate, Some(workspace_root)) {
        return None;
    }
    let root = parse_unc_path(js_trim(workspace_root))?;
    let remainder = &candidate.segments[root.segments.len()..];
    Some(if remainder.is_empty() {
        ".".to_owned()
    } else {
        remainder.join("/")
    })
}

/// `source.replace(/[?#].*$/, "")`, where `.` stops at a line break.
fn cut_suffix(source: &str) -> &str {
    let line_start = source
        .char_indices()
        .rfind(|(_, c)| matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}'))
        .map_or(0, |(at, c)| at + c.len_utf8());
    match source[line_start..].find(['?', '#']) {
        Some(at) => &source[..line_start + at],
        None => source,
    }
}

fn is_slash(bytes: &[u8], at: usize) -> bool {
    matches!(bytes.get(at), Some(b'\\' | b'/'))
}

/// Strips `?query#fragment` from a Markdown image source, keeping a Windows `\\?\` prefix.
pub fn strip_local_image_query_and_fragment(source: &str) -> String {
    let bytes = source.as_bytes();
    let extended = is_slash(bytes, 0)
        && is_slash(bytes, 1)
        && bytes.get(2) == Some(&b'?')
        && is_slash(bytes, 3);
    if extended {
        format!("{}{}", &source[..4], cut_suffix(&source[4..]))
    } else {
        cut_suffix(source).to_owned()
    }
}

fn has_prefix_ignoring_case(text: &str, prefix: &str) -> bool {
    text.get(..prefix.len())
        .is_some_and(|start| start.eq_ignore_ascii_case(prefix))
}

fn drive_path(regex: &Regex, text: &str) -> Option<LocalImagePath> {
    let drive = captures(regex, text)?.get(1)?;
    Some(LocalImagePath::Drive(drive.as_str().replace('\\', "/")))
}

/// Parses a local image path or `file:` URI, rejecting Windows device namespace paths.
pub fn parse_local_image_path(source: &str) -> Option<LocalImagePath> {
    let trimmed = js_trim(source);
    if trimmed.is_empty() {
        return None;
    }
    let decode = |value: &str| decode_uri_component(value).unwrap_or_else(|| value.to_owned());
    if has_prefix_ignoring_case(trimmed, "file:") {
        let bare = cut_suffix(trimmed);
        if has_prefix_ignoring_case(bare, "file:///") {
            let decoded = decode(&bare["file://".len()..]);
            if decoded.starts_with("//") || decoded.starts_with("/\\") {
                let unc = if decoded.starts_with("/\\") {
                    &decoded[1..]
                } else {
                    &decoded
                };
                return parse_unc_path(unc).map(LocalImagePath::Unc);
            }
            return Some(
                drive_path(&DRIVE_URI_PATH, &decoded).unwrap_or(LocalImagePath::Posix(decoded)),
            );
        }
        if has_prefix_ignoring_case(bare, "file://") {
            let decoded = decode(&bare["file://".len()..]);
            return parse_unc_path(&format!("//{decoded}")).map(LocalImagePath::Unc);
        }
        return None;
    }
    if let Some(drive) = drive_path(&EXTENDED_LOCAL_DRIVE_PATH, trimmed) {
        return Some(drive);
    }
    let bytes = trimmed.as_bytes();
    if is_slash(bytes, 0) && is_slash(bytes, 1) {
        return parse_unc_path(trimmed).map(LocalImagePath::Unc);
    }
    if bytes[0].is_ascii_alphabetic() && bytes.get(1) == Some(&b':') && is_slash(bytes, 2) {
        return Some(LocalImagePath::Drive(trimmed.replace('\\', "/")));
    }
    Some(if trimmed.starts_with('/') {
        LocalImagePath::Posix(trimmed.to_owned())
    } else {
        LocalImagePath::Relative(trimmed.to_owned())
    })
}
