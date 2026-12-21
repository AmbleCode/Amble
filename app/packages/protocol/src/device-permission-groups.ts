import type { DaemonPermission } from "./daemon-permissions.js";

/**
 * The permission groups an Owner can grant to a paired device.
 *
 * `hub.execute` is intentionally not part of any device group: Amble has no Hub
 * connection to grant it to, and it is not offered to paired devices.
 */
export const DEVICE_PERMISSION_GROUPS = [
  {
    id: "settings",
    permissions: ["daemon.read", "daemon.manage"],
  },
  {
    id: "devices",
    permissions: ["access.manage", "tunnel.manage", "peer.manage"],
  },
  {
    id: "chats",
    permissions: ["workspace.read", "workspace.write", "workspace.manage"],
  },
  {
    id: "automation",
    permissions: ["automation.manage", "desktop.use"],
  },
  {
    id: "publishing",
    permissions: ["publish.manage", "deploy.manage", "deploy.admin"],
  },
] as const satisfies readonly { id: string; permissions: readonly DaemonPermission[] }[];

export type DevicePermissionGroup = (typeof DEVICE_PERMISSION_GROUPS)[number];
export type DevicePermissionGroupId = DevicePermissionGroup["id"];

export const DEVICE_PERMISSION_GROUP_IDS = DEVICE_PERMISSION_GROUPS.map(
  (group) => group.id,
) as readonly DevicePermissionGroupId[];

/** Every permission a paired Owner device can hold, in group order. */
export const DEVICE_PERMISSIONS: readonly DaemonPermission[] = DEVICE_PERMISSION_GROUPS.flatMap(
  (group) => [...group.permissions],
);
