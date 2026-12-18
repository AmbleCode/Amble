import {
  FULL_ACCESS_PERMISSIONS,
  type DaemonPermission,
} from "@getpaseo/protocol/daemon-permissions";

// Existing owners share through access.manage. Keep the new app.share member out
// of persisted Owner invitations so previous clients can still parse them.
// The set is defined beside the permission list so the CLI and the app grant exactly
// what a host issues.
export const OWNER_PERMISSIONS: readonly DaemonPermission[] = FULL_ACCESS_PERMISSIONS;
