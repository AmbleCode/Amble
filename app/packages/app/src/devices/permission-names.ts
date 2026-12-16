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
};

/** What a permission lets a device do, in words. A newer computer can send one we don't know. */
export function permissionName(permission: string, t: TFunction): string {
  const key = Object.hasOwn(KEYS, permission) ? KEYS[permission as DaemonPermission] : "other";
  return t(`deviceList.permission.${key}`);
}

/**
 * Every permission a device can hold, ticked when this one holds it. `app.share` is not part of
 * Full Access, so it is listed only for a device that was given it.
 */
export function permissionItems(permissions: readonly string[], t: TFunction): AccessItem[] {
  return DAEMON_PERMISSIONS.filter(
    (permission) => permission !== "app.share" || permissions.includes(permission),
  ).map((permission) => ({
    label: permissionName(permission, t),
    raw: permission,
    allowed: permissions.includes(permission),
  }));
}
