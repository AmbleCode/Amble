//! Hand-written hooks of `src/host-settings.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::check(
    "host_settings.super_refine.eaad60d79e",
    launch_profile_placeholders,
)];

fn launch_profile_placeholders(profile: &mut Value) -> bool {
    let project = profile["target"] == "project";
    let required = if project { "{project}" } else { "{file}" };
    let Some(arguments) = profile["arguments"].as_array() else {
        return false;
    };
    let arguments: Vec<&str> = arguments.iter().filter_map(Value::as_str).collect();
    arguments.contains(&required)
        && !arguments.iter().any(|&argument| {
            argument.contains('\0')
                || (argument.contains(['{', '}'])
                    && argument != "{project}"
                    && argument != "{file}")
                || (project && argument == "{file}")
        })
}
