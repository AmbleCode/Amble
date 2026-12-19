//! Hand-written hooks of `src/file-git-status.ts`. Ids are listed in `hooks-manifest.json`.

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine("file_git_status.refine.6f51266dd3", |value| {
    value.as_str().is_some_and(is_repository_path)
})];

fn is_repository_path(path: &str) -> bool {
    let bytes = path.as_bytes();
    let drive = bytes.len() > 1 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':';
    !path.contains('\0')
        && !path.starts_with('/')
        && !drive
        && !path.split('/').any(|part| part == "." || part == "..")
}
