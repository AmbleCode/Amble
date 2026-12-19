//! Hand-written hooks of `src/native-preview-control.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::devices::js::json_bytes;
use crate::Hook;

fn is_relative_source_path(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        let bytes = path.as_bytes();
        let has_drive = bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':';
        !path.contains('\\')
            && path
                .chars()
                .all(|character| character >= ' ' && character != '\u{7f}')
            && !path.starts_with('/')
            && !has_drive
            && path
                .split('/')
                .all(|part| !part.is_empty() && part != "." && part != "..")
    })
}

fn within_diagnostics_bytes(value: &Value) -> bool {
    json_bytes(value) <= 32 * 1024
}

fn within_16_kib(value: &Value) -> bool {
    json_bytes(value) <= 16 * 1024
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine(
        "native_preview_control.refine.169e3deb4a",
        is_relative_source_path,
    ),
    Hook::refine(
        "native_preview_control.refine.395195fe60",
        within_diagnostics_bytes,
    ),
    Hook::refine("native_preview_control.refine.dab238c7db", within_16_kib),
    Hook::refine(
        "native_preview_control.refine.f863ee326b",
        within_diagnostics_bytes,
    ),
];
