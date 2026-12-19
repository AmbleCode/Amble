//! Hand-written hooks of `src/browser-automation/capabilities.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::generated::browser_automation_rpc_schemas::BROWSER_AUTOMATION_COMMAND_NAME_SCHEMA;
use crate::Hook;

/// Keeps the known commands, once each; none left is an error.
fn supported_commands(value: Option<Value>) -> Result<Option<Value>, String> {
    let commands = value
        .as_ref()
        .and_then(Value::as_array)
        .ok_or("expected array")?;
    let mut supported: Vec<Value> = Vec::new();
    for command in commands {
        if BROWSER_AUTOMATION_COMMAND_NAME_SCHEMA
            .validate(command)
            .is_ok()
            && !supported.contains(command)
        {
            supported.push(command.clone());
        }
    }
    if supported.is_empty() {
        return Err(
            "supportedCommands must include at least one known browser automation command"
                .to_owned(),
        );
    }
    Ok(Some(Value::Array(supported)))
}

pub(crate) static HOOKS: &[Hook] = &[Hook::transform(
    "browser_automation_capabilities.transform.5fb85ee598",
    supported_commands,
)];
