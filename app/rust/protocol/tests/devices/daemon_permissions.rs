//! Counterpart of `daemon_permissions` tests.

use amble_protocol::generated::daemon_permissions::DAEMON_PERMISSION_SCHEMA as PERMISSION;
use amble_protocol::generated::remote_access::REMOTE_PERMISSIONS_SCHEMA as REMOTE;
use amble_protocol::generated::ROOTS;
use amble_protocol::logic::devices::connect::remote::DAEMON_PERMISSIONS;
use serde_json::json;

use crate::client_preview::{parsed, rejects};

// TypeScript asserts object and type identity of the `messages.ts` re-exports. Here the
// equivalent is that the permission schema is generated exactly once.
#[test]
fn existing_messages_exports_retain_permission_object_and_type_identity() {
    let definitions: Vec<&str> = ROOTS
        .iter()
        .map(|root| root.name)
        .filter(|name| name.ends_with("::DaemonPermissionSchema"))
        .collect();
    assert_eq!(definitions, ["daemon_permissions::DaemonPermissionSchema"]);
}

#[test]
fn permission_membership_and_ordering_retain_the_established_policy() {
    assert_eq!(
        DAEMON_PERMISSIONS,
        [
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
        ]
    );
    for permission in DAEMON_PERMISSIONS {
        assert_eq!(parsed(&PERMISSION, &json!(permission)), json!(permission));
        assert_eq!(parsed(&REMOTE, &json!([permission])), json!([permission]));
    }
    let all = json!(DAEMON_PERMISSIONS);
    assert_eq!(parsed(&REMOTE, &all), all);
}

#[test]
fn denies_unknown_or_malformed_permission() {
    for permission in [
        json!(""),
        json!("unknown"),
        json!("desktop.manage"),
        json!("daemon.read "),
        json!(null),
        json!(1),
    ] {
        rejects(&PERMISSION, &permission);
        rejects(&REMOTE, &json!([permission]));
    }
}

#[test]
fn remote_grants_retain_their_nonempty_32_member_bounds() {
    rejects(&REMOTE, &json!([]));
    let grants = parsed(&REMOTE, &json!(vec!["desktop.use"; 32]));
    assert_eq!(grants.as_array().map(Vec::len), Some(32));
    rejects(&REMOTE, &json!(vec!["desktop.use"; 33]));
}
