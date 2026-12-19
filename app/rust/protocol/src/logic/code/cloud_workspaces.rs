//! `cloudWorkspaceRequestRoute` and `cloudWorkspaceResponseSchema` of `src/cloud-workspaces.ts`.

use serde_json::{json, Value};

use super::js::encode_uri_component;
use crate::generated::cloud_workspaces as schemas;
use crate::Failure;

const BASE: &str = "/v1/cloud-workspaces";

/// The control route of a bridge request that already passed its schema: `method`, `path` and,
/// for a `POST`, `body` and `requestId`.
pub fn cloud_workspace_request_route(request: &Value) -> Value {
    let action = request["action"].as_str().unwrap_or_default();
    let id = || encode_uri_component(request["id"].as_str().unwrap_or_default());
    let get = |path: String| json!({ "method": "GET", "path": path });
    let post = |path: String, body: Value| {
        json!({
            "method": "POST", "path": path, "body": body, "requestId": request["requestId"],
        })
    };
    let input = || request["input"].clone();
    match action {
        "catalog" => get(format!("{BASE}/catalog")),
        "list" => get(BASE.to_owned()),
        "meter" | "checkpoint-grants" | "environments" | "github" => {
            get(format!("{BASE}/{action}"))
        }
        "github-install" => post(format!("{BASE}/github/install-intent"), json!({})),
        "github-remove" => post(format!("{BASE}/github/remove"), input()),
        "environment-save" => post(format!("{BASE}/environments"), input()),
        "environment-delete" => post(format!("{BASE}/environments/{}/delete", id()), input()),
        "get" => get(format!("{BASE}/{}", id())),
        "snapshots" => get(format!("{BASE}/{}/snapshots", id())),
        "export-status" => get(format!("{BASE}/{}/export", id())),
        "export" => post(format!("{BASE}/{}/export", id()), json!({})),
        "export-cancel" => post(format!("{BASE}/{}/export/cancel", id()), json!({})),
        "create" => post(BASE.to_owned(), input()),
        "budget" => post(format!("{BASE}/budget"), input()),
        _ => post(format!("{BASE}/{}/{action}", id()), input()),
    }
}

/// Reads the reply to a bridge request with the schema its action calls for.
pub fn cloud_workspace_response(request: &Value, reply: &Value) -> Result<Value, Failure> {
    macro_rules! read {
        ($schema:ident) => {
            schemas::$schema.validate(reply)
        };
    }
    match request["action"].as_str().unwrap_or_default() {
        "catalog" => read!(CLOUD_WORKSPACE_CATALOG_SCHEMA),
        "checkpoint-grants" => read!(CLOUD_CHECKPOINT_GRANTS_SCHEMA),
        "environments" => read!(CLOUD_ENVIRONMENT_LIST_SCHEMA),
        "github" => read!(CLOUD_GITHUB_INSTALLATION_LIST_SCHEMA),
        "github-install" => read!(CLOUD_GITHUB_INSTALL_INTENT_SCHEMA),
        "github-remove" => read!(CLOUD_GITHUB_REMOVED_SCHEMA),
        "environment-save" | "environment-delete" => read!(CLOUD_ENVIRONMENT_SCHEMA),
        "list" => read!(CLOUD_WORKSPACE_LIST_SCHEMA),
        "meter" => read!(CLOUD_WORKSPACE_METER_SCHEMA),
        "get" => read!(CLOUD_COMPUTER_SCHEMA),
        "snapshots" => read!(CLOUD_SNAPSHOT_LIST_SCHEMA),
        "budget" => read!(CLOUD_WORKSPACE_USAGE_SCHEMA),
        "connection" => read!(CLOUD_WORKSPACE_CONNECTION_SCHEMA),
        "checkpoint-binding" => read!(CLOUD_WORKSPACE_CHECKPOINT_BINDING_SCHEMA),
        "export-status" | "export" | "export-cancel" => read!(CLOUD_EXPORT_STATUS_SCHEMA),
        _ => read!(CLOUD_WORKSPACE_MUTATION_RESULT_SCHEMA),
    }
}
