import type { SharedContentItem } from "@getpaseo/protocol/preview-access";
import type { ClientPreviewBridge } from "@/features/mobile-viewer/client-preview/contracts";
import type { ShareAppTarget } from "./share-target";

export type SharedDevice = Awaited<ReturnType<ClientPreviewBridge["hostState"]>>["devices"][number];

export type SharedTarget = ShareAppTarget & {
  item?: SharedContentItem;
  missing?: true;
  needsViewerSelection?: true;
};

export interface SharedContentRow {
  target: SharedTarget;
  devices: SharedDevice[];
}

type HostSnapshot = Awaited<ReturnType<ClientPreviewBridge["hostState"]>>;

export function shareInventoryRows(
  workspaceId: string,
  state: HostSnapshot,
  items: SharedContentItem[],
  canManage: boolean,
  selectedApp?: string,
): SharedContentRow[] {
  const native = new Set(
    state.nativeTargets
      ?.filter((target) => target.workspaceId === workspaceId)
      .map((target) => target.scriptName),
  );
  const grants = canManage
    ? (state.devices ?? []).filter(
        (device) =>
          !("nativeScope" in device && device.nativeScope) && !native.has(device.scriptName),
      )
    : [];
  // A saved viewer-app choice retargets legacy app grants for the workspace. The sheet must
  // never create a link for a different app or silently move the workspace's existing viewers.
  const targets = selectedApp
    ? state.targets.map((target) =>
        target.workspaceId === workspaceId && target.scriptName !== selectedApp
          ? { ...target, needsViewerSelection: true as const }
          : target,
      )
    : state.targets;
  return groupSharedContent(workspaceId, targets, items, grants);
}

export function withoutRevokedDevice(
  rows: SharedContentRow[],
  deviceId: string,
): SharedContentRow[] {
  return rows.flatMap((row) => {
    const devices = row.devices.filter((device) => device.id !== deviceId);
    return row.target.missing && !devices.length ? [] : [{ ...row, devices }];
  });
}

/** Grants are tied to the host's target identity, including items the add-on no longer lists. */
export function groupSharedContent(
  workspaceId: string,
  targets: ShareAppTarget[],
  items: SharedContentItem[],
  devices: SharedDevice[],
): SharedContentRow[] {
  const rows = new Map<string, SharedContentRow>();
  for (const target of targets) {
    if (target.workspaceId === workspaceId) rows.set(target.scriptName, { target, devices: [] });
  }
  for (const item of items) {
    if (item.workspaceId === workspaceId && !rows.has(item.scriptName))
      rows.set(item.scriptName, { target: { ...item, item }, devices: [] });
  }
  for (const device of devices) {
    if (device.workspaceId !== workspaceId) continue;
    let row = rows.get(device.scriptName);
    if (!row) {
      row = {
        target: {
          workspaceId,
          scriptName: device.scriptName,
          title: "",
          available: false,
          missing: true,
        },
        devices: [],
      };
      rows.set(device.scriptName, row);
    }
    row.devices.push(device);
  }
  return Array.from(rows.values());
}
