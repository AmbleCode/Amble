//! `src/project-tool-discovery.ts`: the classification of a host's installed applications.

use serde_json::{json, Value};

use super::js::is_space;

/// Only native application targets from the host's catalog, never shell commands.
pub fn is_installed_application_target(target: &str) -> bool {
    if target.is_empty() || target.encode_utf16().count() > 500 || target.chars().any(|c| c < ' ') {
        return false;
    }
    let lower = target.to_ascii_lowercase();
    let separator = |c: char| c == '\\' || c == '/';
    let line_break = |c: char| matches!(c, '\u{2028}' | '\u{2029}');
    // `.+\.exe$` after a drive or a `\\server\share\` root.
    let rest = match lower.as_bytes() {
        [drive, b':', b'\\' | b'/', ..] if drive.is_ascii_lowercase() => Some(&lower[3..]),
        _ => lower.strip_prefix("\\\\").and_then(|unc| {
            let (server, unc) = unc.split_once(separator)?;
            let (share, rest) = unc.split_once(separator)?;
            (!server.is_empty() && !share.is_empty()).then_some(rest)
        }),
    };
    let windows = rest
        .and_then(|rest| rest.strip_suffix(".exe"))
        .is_some_and(|name| !name.is_empty() && !name.contains(line_break));
    windows || (target.starts_with('/') && !target.contains('\\') && lower.ends_with(".app"))
}

/// Classification of a host catalog entry, never permission to run its target.
pub fn match_installed_project_tool(name: &str, target: &str) -> Option<Value> {
    let excluded = name
        .to_ascii_lowercase()
        .split(|c: char| is_space(c) || matches!(c, '_' | '.' | '-'))
        .any(|word| {
            matches!(
                word,
                "hub" | "elements" | "installer" | "install" | "setup" | "uninstall"
            )
        });
    if excluded || !is_installed_application_target(target) {
        return None;
    }
    let basename = target
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let photoshop_app = basename.strip_suffix(".app").is_some_and(|stem| {
        let stem = stem.strip_prefix("adobe ").unwrap_or(stem);
        stem.strip_prefix("photoshop").is_some_and(|year| {
            year.is_empty()
                || year.strip_prefix(" 20").is_some_and(|digits| {
                    digits.len() == 2 && digits.bytes().all(|b| b.is_ascii_digit())
                })
        })
    });
    match basename.as_str() {
        "unity.exe" | "unity.app" => Some(json!({
            "projectTool": "unity",
            "projectLaunch": { "target": "project", "arguments": ["-projectPath", "{project}"] },
        })),
        name if name == "photoshop.exe" || photoshop_app => Some(json!({
            "projectTool": "photoshop",
            "projectLaunch": {
                "target": "file", "arguments": ["{file}"], "extensions": [".psd", ".psb"],
            },
        })),
        "blender.exe" | "blender.app" => Some(json!({
            "projectTool": "blender",
            "projectLaunch": {
                "target": "file", "arguments": ["--disable-autoexec", "{file}"],
                "extensions": [".blend"],
            },
        })),
        _ => None,
    }
}
