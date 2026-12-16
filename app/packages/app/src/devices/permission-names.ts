import type { TFunction } from "i18next";
import type { DaemonPermission } from "@getpaseo/protocol/messages";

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
