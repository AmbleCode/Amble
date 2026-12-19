import { DAEMON_PERMISSIONS, type DaemonPermission } from "@getpaseo/protocol/messages";

// Existing owners share through access.manage. Keep the new app.share member out
// of persisted Owner invitations so previous clients can still parse them.
// Amble has no Hub connection to grant hub.execute to, so paired devices do not receive it.
// Kept in its own module so the CLI can request exactly the set a host issues
// without loading session authorization.
export const OWNER_PERMISSIONS: readonly DaemonPermission[] = DAEMON_PERMISSIONS.filter(
  (permission) => permission !== "app.share" && permission !== "hub.execute",
);
