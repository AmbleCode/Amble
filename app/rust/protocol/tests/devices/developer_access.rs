//! Counterpart of `developer_access` tests.

use amble_protocol::generated::developer_access::DEVELOPER_PERMISSIONS_SCHEMA as SCHEMA;
use amble_protocol::logic::devices::connect::remote::DEVELOPER_PERMISSIONS;
use serde_json::json;

use crate::client_preview::{parsed, rejects};

#[test]
fn developer_enrollment_permissions_must_match_the_exact_accepted_contract() {
    let mut reversed = DEVELOPER_PERMISSIONS;
    reversed.reverse();
    parsed(&SCHEMA, &json!(reversed));
    let mut extra = DEVELOPER_PERMISSIONS.to_vec();
    extra.push("daemon.write");
    for permissions in [
        json!(extra),
        json!(["workspace.read", "workspace.write"]),
        json!(["workspace.read", "workspace.read", "daemon.read"]),
    ] {
        rejects(&SCHEMA, &permissions);
    }
}
