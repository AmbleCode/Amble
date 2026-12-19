//! Hand-written hooks of `src/cloud-workspace-checkpoints.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::code::js::has_control_or_del;
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "cloud_workspace_checkpoints.refine.7c296b1eb1",
    relative_path,
)];

fn relative_path(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        !path.starts_with('/')
            && !path.contains(['\\', ':'])
            && !has_control_or_del(path)
            && path
                .split('/')
                .all(|part| !part.is_empty() && part != "." && part != "..")
    })
}
