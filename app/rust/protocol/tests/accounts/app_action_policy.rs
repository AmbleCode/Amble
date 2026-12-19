use amble_protocol::generated::messages::MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA;
use amble_protocol::generated::orchestration_config::HOST_REMOTE_ACCESS_SCHEMA;
use serde_json::json;

use crate::{accepts, rejects};

#[test]
fn capability_is_optional_and_accepts_owner_or_developer_never_viewer() {
    for capability in ["shareApp", "publish"] {
        assert_eq!(accepts(&HOST_REMOTE_ACCESS_SCHEMA, json!({})), json!({}));
        for role in ["owner", "developer"] {
            accepts(
                &MUTABLE_DAEMON_CONFIG_PATCH_SCHEMA,
                json!({ "features": { "remoteAccess": {
                    (capability): { "enabled": true, "minimumRole": role },
                } } }),
            );
        }
        for role in ["viewer", "admin", ""] {
            rejects(
                &HOST_REMOTE_ACCESS_SCHEMA,
                json!({ (capability): { "enabled": true, "minimumRole": role } }),
            );
        }
    }
}
