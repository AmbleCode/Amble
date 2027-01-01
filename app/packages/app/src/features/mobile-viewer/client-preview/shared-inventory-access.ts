import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedContentItem } from "@getpaseo/protocol/preview-access";
import type { ClientPreviewBridge } from "./contracts";
import type { SharedKind } from "./shared-inventory-row";

type State =
  | Awaited<ReturnType<DaemonClient["getPreviewAccessState"]>>
  | Awaited<ReturnType<ClientPreviewBridge["hostState"]>>;

const targetKey = ({ workspaceId, scriptName }: { workspaceId: string; scriptName: string }) =>
  JSON.stringify([workspaceId, scriptName]);

/** Only enrolled grants count. An offered item or an unredeemed invitation isn't a grant. */
export async function readSharedAccess(
  state: State,
  listItems?: (workspaceId: string) => Promise<SharedContentItem[]>,
) {
  const apps = new Map(state.targets.map((target) => [targetKey(target), target]));
  const native = new Map(state.nativeTargets?.map((target) => [targetKey(target), target]));
  const workspaces = new Set(
    state.devices
      .filter((device) => !apps.has(targetKey(device)) && !native.has(targetKey(device)))
      .map((device) => device.workspaceId),
  );
  const items = new Map<string, SharedContentItem>();
  let partial = false;
  // Read only workspaces with an unmatched grant, keeping requests bounded per host.
  for (const workspaceId of workspaces) {
    if (!listItems) break;
    try {
      for (const item of await listItems(workspaceId)) {
        if (item.workspaceId === workspaceId) items.set(targetKey(item), item);
      }
    } catch {
      partial = true;
    }
  }

  const rows = state.devices.map((device) => {
    const key = targetKey(device);
    const item = items.get(key);
    const app = apps.get(key);
    const target = item ?? native.get(key) ?? app;
    const kind: SharedKind = item
      ? item.kind === "video"
        ? "video"
        : "item"
      : target
        ? app?.publishedBuild
          ? "appAccess"
          : "preview"
        : "item";
    return { device, kind, title: target?.title, knownWorkspace: Boolean(target) };
  });
  return { rows, partial };
}
