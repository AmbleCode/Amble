//! Hand-written hooks of `src/developer-access.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

const DEVELOPER_PERMISSIONS: [&str; 3] = ["workspace.read", "workspace.write", "daemon.read"];

fn is_the_developer_grant(permissions: &Value) -> bool {
    permissions.as_array().is_some_and(|permissions| {
        permissions.len() == DEVELOPER_PERMISSIONS.len()
            && DEVELOPER_PERMISSIONS
                .iter()
                .all(|wanted| permissions.iter().any(|p| p == wanted))
    })
}

pub(crate) static HOOKS: &[Hook] = &[Hook::refine(
    "developer_access.refine.0ff861fb78",
    is_the_developer_grant,
)];
