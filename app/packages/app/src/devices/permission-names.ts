import type { TFunction } from "i18next";
import { DAEMON_PERMISSIONS, type DaemonPermission } from "@getpaseo/protocol/messages";
import type { AccessItem } from "@/features/pairing/pair-device/access-details";

const KEYS: Record<DaemonPermission, string> = {
  "daemon.read": "daemonRead",
  "daemon.manage": "daemonManage",
  "tunnel.manage": "tunnelManage",
  "access.manage": "accessManage",
  "app.share": "appShare",
  "workspace.read": "workspaceRead",
  "workspace.write": "workspaceWrite",
  "workspace.manage": "workspaceManage",
  "desktop.use": "desktopUse",
  "automation.manage": "automationManage",
  "hub.execute": "hubExecute",
  "publish.manage": "publishManage",
  "peer.manage": "peerManage",
  "deploy.manage": "deployManage",
  "deploy.admin": "deployAdmin",
  "permissions.manage": "permissionsManage",
  "desktop.control": "desktopControl",
};

const KNOWN: ReadonlySet<string> = new Set(DAEMON_PERMISSIONS);

/** What a permission lets a device do, in words. A newer computer can send one we don't know. */
export function permissionName(permission: string, t: TFunction): string {
  const key = Object.hasOwn(KEYS, permission) ? KEYS[permission as DaemonPermission] : "other";
  return t(`deviceList.permission.${key}`);
}

/** A newer computer's permission names, in the order the computer sent them. */
function unknownPermissions(permissions: readonly string[]): string[] {
  return [...new Set(permissions)].filter(
    (permission) => permission.length > 0 && !KNOWN.has(permission),
  );
}

/**
 * Every permission a device can hold, ticked when this one holds it. `app.share` is not part of
 * Full Access, so it is listed only for a device that was given it. Names a newer computer sent
 * are listed after the known ones instead of being dropped.
 */
export function permissionItems(permissions: readonly string[], t: TFunction): AccessItem[] {
  return [
    ...DAEMON_PERMISSIONS.filter(
      (permission) => permission !== "app.share" || permissions.includes(permission),
    ).map((permission) => ({
      label: permissionName(permission, t),
      raw: permission,
      allowed: permissions.includes(permission),
    })),
    ...unknownPermissions(permissions).map((permission) => ({
      label: permissionName(permission, t),
      raw: permission,
      allowed: true,
    })),
  ];
}

/**
 * The choices a host offers when approving a device, ticked when chosen. `available` comes from
 * the host, so a permission this app does not know is still listed and can be kept.
 */
export function permissionChoices(
  available: readonly string[],
  selected: readonly string[],
  t: TFunction,
): AccessItem[] {
  const chosen = new Set(selected);
  const offered = new Set(available);
  return [
    ...DAEMON_PERMISSIONS.filter((permission) => offered.has(permission)),
    ...unknownPermissions(available),
  ].map((permission) => ({
    label: permissionName(permission, t),
    raw: permission,
    allowed: chosen.has(permission),
  }));
}
