import type { SharedContentItem } from "@getpaseo/protocol/preview-access";
import type { ClientPreviewBridge } from "@/features/mobile-viewer/client-preview/contracts";
import {
  shareInventoryRows,
  withoutRevokedDevice,
  type SharedContentRow,
  type SharedTarget,
} from "./shared-content-model";
import { resolveWorkspaceShareTarget, type ShareAppTarget } from "./share-target";

export type ShareLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      target: SharedTarget | null;
      targets?: SharedTarget[];
      rows?: SharedContentRow[];
      remotePreview?: boolean;
      itemsPending?: boolean;
      itemsFailed?: boolean;
    };

type HostSnapshot = Awaited<ReturnType<ClientPreviewBridge["hostState"]>>;
type ViewerApps = Awaited<ReturnType<NonNullable<ClientPreviewBridge["viewerApps"]>>>;

interface HostAnswer {
  attempt: number;
  hostState: HostSnapshot;
  viewerApps: ViewerApps | null | undefined;
}

interface ShareLoadInput {
  bridge: ClientPreviewBridge;
  /** Set only when the host lists add-on items for this sheet. */
  itemsClient: {
    getPreviewSharedContent(workspaceId: string): Promise<SharedContentItem[]>;
  } | null;
  workspaceId: string;
  scriptName: string | undefined;
  localBuilds: boolean;
  useInventory: boolean;
  canManage: boolean;
  /** Devices revoked in this sheet; a late answer must not bring them back. */
  revoked: ReadonlySet<string>;
  current(): boolean;
  onLoad(state: ShareLoadState): void;
  onStreamSources(sources: { id: string; displayLabel?: string }[]): void;
}

function resolveSavedShareTarget(
  targets: ShareAppTarget[],
  workspaceId: string,
  scriptName: string | undefined,
  selectedApp: string | undefined,
) {
  return resolveWorkspaceShareTarget(targets, {
    workspaceId,
    scriptName: selectedApp ?? scriptName,
  });
}

function inventoryState(
  input: ShareLoadInput,
  hostState: HostSnapshot,
  selectedApp: string | undefined,
  items: SharedContentItem[] | null,
  itemsFailed: boolean,
) {
  const itemsPending = input.itemsClient !== null && !items && !itemsFailed;
  let rows = shareInventoryRows(
    input.workspaceId,
    hostState,
    items ?? [],
    input.canManage,
    selectedApp,
  );
  // A grant for an item that is not listed yet is not a removed item.
  if (itemsPending) rows = rows.filter((row) => !row.target.missing);
  for (const deviceId of input.revoked) rows = withoutRevokedDevice(rows, deviceId);
  const remotePreview =
    "remotePreview" in hostState && typeof hostState.remotePreview === "boolean"
      ? hostState.remotePreview
      : undefined;
  return { rows, remotePreview, itemsPending, itemsFailed: itemsFailed && !items };
}

/**
 * The requests behind one open Share sheet. Being slow is never a failure: `start` can be called
 * again to ask once more, every unanswered request may still fill the sheet, and the newest
 * answer wins.
 */
export function createShareLoad(input: ShareLoadInput) {
  const { bridge, itemsClient, workspaceId, scriptName } = input;
  let closed = false;
  let latest = 0;
  let host: HostAnswer | null = null;
  let items: { attempt: number; list: SharedContentItem[] } | null = null;
  let itemsFailed = false;
  const live = () => !closed && input.current();

  const publish = () => {
    if (!host) return;
    const { hostState, viewerApps } = host;
    const selectedApp = viewerApps?.selections.find(
      (selection) => selection.workspaceId === workspaceId,
    )?.scriptName;
    input.onLoad({
      status: "ready",
      target: resolveSavedShareTarget(hostState.targets, workspaceId, scriptName, selectedApp),
      targets: hostState.targets.filter(
        (target) =>
          target.workspaceId === workspaceId &&
          (scriptName === undefined || target.scriptName === scriptName),
      ),
      ...(input.useInventory &&
        inventoryState(input, hostState, selectedApp, items?.list ?? null, itemsFailed)),
    });
  };

  const loadItems = (attempt: number) => {
    void itemsClient?.getPreviewSharedContent(workspaceId).then(
      (list) => {
        if (!live() || (items && items.attempt > attempt)) return undefined;
        items = { attempt, list };
        publish();
        return undefined;
      },
      () => {
        if (!live() || attempt !== latest) return;
        itemsFailed = true;
        publish();
      },
    );
  };

  const loadHost = async (attempt: number) => {
    const hostState = await bridge.hostState(
      input.localBuilds
        ? {
            includeBuildDownloads: true,
            ...(input.useInventory && { includeBuildVersions: true as const }),
          }
        : undefined,
    );
    const viewerApps = await bridge.viewerApps?.().catch(() => null);
    if (!live() || (host && host.attempt > attempt)) return;
    host = { attempt, hostState, viewerApps };
    publish();
    // Stream sources are read after the target resolves; a failure here fails the load the same
    // way a host-state failure does.
    const sources = await (bridge.streamSources?.() ?? []);
    if (live() && host.attempt === attempt) input.onStreamSources([...sources]);
  };

  return {
    start() {
      const attempt = ++latest;
      itemsFailed = false;
      if (host) publish();
      else input.onLoad({ status: "loading" });
      loadItems(attempt);
      loadHost(attempt).catch(() => {
        // An older request's failure, or one after a good answer, changes nothing.
        if (!live() || attempt !== latest || (host && host.attempt !== attempt)) return;
        input.onLoad({ status: "error" });
      });
    },
    close() {
      closed = true;
    },
  };
}
