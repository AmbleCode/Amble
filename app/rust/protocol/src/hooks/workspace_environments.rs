//! Hand-written hooks of `src/workspace-environments.ts`. Ids are listed in `hooks-manifest.json`.

use crate::hooks_util::has_no_nul;
use crate::logic::code::js::{has_control, has_control_or_del, truthy, unique_by};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("workspace_environments.refine.1dec0e2be0", |value| {
        value
            .as_str()
            .is_some_and(|text| !text.contains(['\0', '\r', '\n']))
    }),
    Hook::refine("workspace_environments.refine.4d39cb04a8", |recipe| {
        truthy(recipe.get("suspend")) == truthy(recipe.get("resume"))
    }),
    Hook::refine("workspace_environments.refine.682188084f", |value| {
        value.as_str().is_some_and(is_absolute_without_parent)
    }),
    Hook::refine("workspace_environments.refine.82fcf4af03", |value| {
        value.as_str().is_some_and(|text| !has_control_or_del(text))
    }),
    Hook::refine("workspace_environments.refine.b09fdd5b64", |file| {
        unique_by(&file["recipes"], "id")
    }),
    Hook::refine("workspace_environments.refine.f3a97a8d1b", has_no_nul),
];

fn is_absolute_without_parent(path: &str) -> bool {
    let bytes = path.as_bytes();
    let drive = bytes.len() > 2
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && matches!(bytes[2], b'/' | b'\\');
    !has_control(path)
        && !path.split(['/', '\\']).any(|part| part == "..")
        && (path.starts_with('/') || drive)
}
