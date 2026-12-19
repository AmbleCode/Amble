//! `isWorkspaceNotificationMuted` of `src/workspace-notifications.ts`.

use serde_json::Value;

/// `mutes` maps a workspace to its deadline in milliseconds, or to `null` for no deadline.
pub fn is_workspace_notification_muted(
    mutes: Option<&Value>,
    workspace_id: Option<&str>,
    now: f64,
) -> bool {
    let until = workspace_id.and_then(|id| mutes?.get(id));
    until.is_some_and(|until| until.is_null() || until.as_f64().is_some_and(|until| until > now))
}
