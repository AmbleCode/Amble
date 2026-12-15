import { DAEMON_PERMISSIONS, type DaemonPermission } from "@getpaseo/protocol/daemon-permissions";

// Existing owners share through access.manage. Keep the new app.share member out
// of persisted Owner invitations so previous clients can still parse them.
// Kept in its own module so the CLI can request exactly the set a host issues
// without loading session authorization.
export const OWNER_PERMISSIONS: readonly DaemonPermission[] = DAEMON_PERMISSIONS.filter(
  (permission) => permission !== "app.share",
);
