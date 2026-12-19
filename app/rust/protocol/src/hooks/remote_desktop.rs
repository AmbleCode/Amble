//! Hand-written hooks of `src/remote-desktop.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

fn has_control(text: &str) -> bool {
    text.chars().any(|character| character < ' ')
}

/// A relative path with no drive, empty, `.` or `..` part.
fn is_project_file(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        let bytes = path.as_bytes();
        let has_drive = bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':';
        !has_control(path)
            && !path.starts_with(['\\', '/'])
            && !has_drive
            && !path
                .split(['\\', '/'])
                .any(|part| part == ".." || part == "." || part.is_empty())
    })
}

fn has_no_control(value: &Value) -> bool {
    value.as_str().is_some_and(|text| !has_control(text))
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("remote_desktop.refine.51ccd8e6f2", is_project_file),
    Hook::refine("remote_desktop.refine.b373d42c10", has_no_control),
];
