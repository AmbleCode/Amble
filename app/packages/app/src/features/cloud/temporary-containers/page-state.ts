import type { TemporaryContainerRuntimeStatus } from "@getpaseo/protocol/temporary-containers";
import type { ContainerInventoryState } from "./inventory-model";
import type { TemporaryContainersState } from "./model";

export type ContainersTab = "running" | "temporary";
export type ContainersListError = "running" | "temporary" | null;

/**
 * The list turns into two columns when the settings pane is wide enough to keep
 * a readable list beside the creation panel. Below that the panel follows the
 * list in the scroll. Measured on the rendered pane, not the device, because a
 * narrow desktop pane behaves like a phone here.
 */
export const CONTAINERS_SPLIT_MIN_WIDTH = 660;
export const CONTAINERS_TOOLBAR_INLINE_MIN_WIDTH = 560;

export interface ContainersPageState {
  runtime: TemporaryContainerRuntimeStatus | null;
  runtimeChecking: boolean;
  runtimeUnavailable: boolean;
  canCreate: boolean;
  runningCount: number | null;
  temporaryCount: number | null;
  showSearch: boolean;
  useSplitLayout: boolean;
  useInlineToolbar: boolean;
  listError: ContainersListError;
}

function countForList(input: {
  supported: boolean;
  connected: boolean;
  failed: boolean;
  ready: boolean;
  count: number;
}): number | null {
  if (!input.supported || !input.connected || input.failed || !input.ready) return null;
  return input.count;
}

/**
 * Derives every value the containers page renders from its two owning models.
 * Counts stay null — and render as an ellipsis — until the owning list actually
 * loaded, so a failed, denied or unavailable read never looks like "0 containers".
 */
export function resolveContainersPageState(input: {
  management: TemporaryContainersState;
  inventory: ContainerInventoryState;
  inventorySupported: boolean;
  isConnected: boolean;
  activeTab: ContainersTab;
  activeCount: number;
  hasQuery: boolean;
  contentWidth: number | null;
  isCompact: boolean;
}): ContainersPageState {
  const { management, inventory, inventorySupported, isConnected, activeTab } = input;
  const runtime = inventory.runtime ?? management.runtime;
  const runtimeChecking =
    runtime === null && (inventory.phase === "loading" || management.phase === "loading");
  const runtimeUnavailable = runtime !== null && !runtime.available;

  const runningCount = countForList({
    supported: inventorySupported,
    connected: isConnected,
    failed: inventory.error !== null || runtimeUnavailable,
    ready: inventory.runtime !== null && inventory.phase === "ready",
    count: inventory.containers.length,
  });
  const temporaryCount = countForList({
    supported: true,
    connected: isConnected,
    failed: management.error === "load" || runtimeUnavailable,
    ready: management.runtime !== null && management.phase === "ready",
    count: management.containers.length,
  });

  let listError: ContainersListError = null;
  if (activeTab === "running") {
    if (inventory.error === "load") listError = "running";
  } else if (management.error === "remove") {
    listError = "temporary";
  }

  return {
    runtime,
    runtimeChecking,
    runtimeUnavailable,
    canCreate: isConnected && !runtimeUnavailable && !management.isCreating,
    runningCount,
    temporaryCount,
    showSearch: input.activeCount > 0 || input.hasQuery,
    useSplitLayout:
      input.contentWidth === null
        ? !input.isCompact
        : input.contentWidth >= CONTAINERS_SPLIT_MIN_WIDTH,
    useInlineToolbar:
      input.contentWidth === null
        ? !input.isCompact
        : input.contentWidth >= CONTAINERS_TOOLBAR_INLINE_MIN_WIDTH,
    listError,
  };
}
