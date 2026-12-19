use amble_protocol::generated::daemon_permissions::DAEMON_PERMISSION_SCHEMA;
use amble_protocol::generated::remote_access::REMOTE_PERMISSIONS_SCHEMA;
use serde_json::{json, Value};

use crate::{accepts, assert_same_schema, rejects};

const DAEMON_PERMISSIONS: [&str; 15] = [
    "daemon.read",
    "daemon.manage",
    "tunnel.manage",
    "access.manage",
    "app.share",
    "workspace.read",
    "workspace.write",
    "workspace.manage",
    "desktop.use",
    "automation.manage",
    "hub.execute",
    "publish.manage",
    "peer.manage",
    "deploy.manage",
    "deploy.admin",
];

#[test]
fn existing_messages_exports_retain_permission_object_and_type_identity() {
    assert_same_schema("messages", "daemon_permissions", "DAEMON_PERMISSION_SCHEMA");
}

#[test]
fn permission_membership_and_ordering_retain_the_established_policy() {
    // The schema's members in declaration order, as the generated type lists them.
    let source = include_str!("../../src/generated/literals.rs");
    let declared = DAEMON_PERMISSIONS
        .map(|permission| {
            let variant: String = permission
                .split('.')
                .map(|word| word[..1].to_uppercase() + &word[1..])
                .collect();
            format!("{variant} = \"{permission}\"")
        })
        .join(", ");
    assert!(source.contains(&format!("{{ {declared} }}")));
    for permission in DAEMON_PERMISSIONS {
        assert_eq!(
            accepts(&DAEMON_PERMISSION_SCHEMA, json!(permission)),
            permission
        );
        assert_eq!(
            accepts(&REMOTE_PERMISSIONS_SCHEMA, json!([permission])),
            json!([permission])
        );
    }
    assert_eq!(
        accepts(&REMOTE_PERMISSIONS_SCHEMA, json!(DAEMON_PERMISSIONS)),
        json!(DAEMON_PERMISSIONS)
    );
}

#[test]
fn denies_unknown_or_malformed_permission() {
    for permission in [
        json!(""),
        json!("unknown"),
        json!("desktop.manage"),
        json!("daemon.read "),
        Value::Null,
        json!(1),
    ] {
        rejects(&DAEMON_PERMISSION_SCHEMA, permission.clone());
        rejects(&REMOTE_PERMISSIONS_SCHEMA, json!([permission]));
    }
}

#[test]
fn remote_grants_retain_their_nonempty_32_member_bounds() {
    rejects(&REMOTE_PERMISSIONS_SCHEMA, json!([]));
    let full = accepts(&REMOTE_PERMISSIONS_SCHEMA, json!(vec!["desktop.use"; 32]));
    assert_eq!(full.as_array().map(Vec::len), Some(32));
    rejects(&REMOTE_PERMISSIONS_SCHEMA, json!(vec!["desktop.use"; 33]));
}
