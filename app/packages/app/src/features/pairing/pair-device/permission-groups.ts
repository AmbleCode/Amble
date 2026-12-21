import type { DaemonPermission } from "@getpaseo/protocol/messages";
import {
  DEVICE_PERMISSION_GROUPS,
  DEVICE_PERMISSION_GROUP_IDS,
  DEVICE_PERMISSIONS,
  type DevicePermissionGroupId,
} from "@getpaseo/protocol/remote-access";

export const DEVICE_PERMISSION_GROUP_COPY: Record<
  DevicePermissionGroupId,
  { label: string; description: string }
> = {
  settings: {
    label: "Computer settings",
    description: "View and change this computer's settings.",
  },
  devices: {
    label: "Devices & connections",
    description: "Manage paired devices, network connections and sharing.",
  },
  chats: {
    label: "Chats & projects",
    description: "Read and send chats and manage projects and workspaces.",
  },
  automation: {
    label: "Automation & desktop",
    description: "Run scheduled automation and use the remote desktop.",
  },
  publishing: {
    label: "Publishing & deployments",
    description: "Publish apps and manage deployments.",
  },
};

export function allPermissionGroupIds(): DevicePermissionGroupId[] {
  return [...DEVICE_PERMISSION_GROUP_IDS];
}

export function permissionsForGroups(
  groups: readonly DevicePermissionGroupId[],
): DaemonPermission[] {
  const chosen = new Set(groups);
  return DEVICE_PERMISSION_GROUPS.filter((group) => chosen.has(group.id)).flatMap((group) => [
    ...group.permissions,
  ]);
}

/** The groups a device fully holds. Partial grants are normalized only when edited. */
export function groupsForPermissions(permissions: readonly string[]): DevicePermissionGroupId[] {
  return DEVICE_PERMISSION_GROUPS.filter((group) =>
    group.permissions.every((permission) => permissions.includes(permission)),
  ).map((group) => group.id);
}

export function hasFullDevicePermissions(permissions: readonly string[]): boolean {
  return DEVICE_PERMISSIONS.every((permission) => permissions.includes(permission));
}

export function describeDevicePermissions(
  permissions: readonly string[] | undefined,
): string | undefined {
  if (permissions === undefined) return undefined;
  if (!permissions.length) return "No permissions";
  if (hasFullDevicePermissions(permissions)) return "Full access";
  const complete = DEVICE_PERMISSION_GROUPS.filter((group) =>
    group.permissions.every((permission) => permissions.includes(permission)),
  );
  const covered = new Set<string>(complete.flatMap((group) => [...group.permissions]));
  const known: readonly string[] = DEVICE_PERMISSIONS;
  const partial = permissions.some(
    (permission) => known.includes(permission) && !covered.has(permission),
  );
  const labels = complete.map((group) => DEVICE_PERMISSION_GROUP_COPY[group.id].label);
  if (partial) labels.push("Custom");
  return labels.length ? labels.join(" · ") : "No permissions";
}
