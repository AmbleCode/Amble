import { Platform } from "react-native";
import { openRemotePreview } from "@/features/mobile-viewer/client-preview";
import {
  createWorkspaceBrowser,
  useBrowserStore,
  createFixedBrowserViewport,
  previewSizeKey,
  rememberedPreviewSize,
} from "@/desktop/browser/store";
import {
  collectAllTabs,
  DEFAULT_PANE_ID,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { isStudioTab } from "./presentation";
import { getPreviewSessionFailure, waitForPreviewDocument } from "./readiness";
import { parseWorkspaceTabPersistenceKey, type WorkspaceTab } from "@/workspace-tabs/model";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import type { PreviewTarget } from "./targets/model";
import {
  readRemoteAppTarget,
  type RemoteAppTarget,
} from "@/features/remote-desktop/remote-app/target";

export interface OpenStudioPreviewInput {
  workspaceKey: string;
  url: string;
  isCompact: boolean;
  /** Linked pages manage only their matched service; null is an unmanaged local webpage. */
  serviceScriptName?: string | null;
  remoteTarget?: {
    serverId: string;
    workspaceId: string;
    scriptName: string;
    initialPath?: string;
  };
  /** Remote-desktop host app opened as a WebRTC viewer in this tab. */
  remoteApp?: RemoteAppTarget;
  previewTarget?: PreviewTarget;
  /**
   * Phones hold one viewer, and keep it after the person leaves it. Set for an explicit run so
   * another app's retained viewer is closed instead of refusing this one.
   */
  replaceExisting?: boolean;
  focus?: boolean;
  onSelected?: () => void;
  /** Called synchronously once the exact Studio tab exists. */
  onOpened?: (tab: WorkspaceTab) => void;
  waitUntilLoaded?: () => boolean;
  /** Called once when the document is still loading after 30 seconds. */
  onSlowLoad?: () => void;
  /** Skip the existing-tab lookup so a distinct studio tab is created each call. */
  alwaysNew?: boolean;
  /**
   * Open the split with an empty guest and no service URL. The pane renders a
   * start screen; the person chooses Script or Native and explicitly starts the
   * selected app. Remote and per-client owners stay separate.
   */
  awaitingStart?: boolean;
}

function matchesPendingPreview(state: Record<string, JsonValue>, input: OpenStudioPreviewInput) {
  return (
    input.awaitingStart &&
    state.awaitingStart === true &&
    state.previewTargetId === input.previewTarget?.id
  );
}

function matchesPreview(tab: WorkspaceTab, input: OpenStudioPreviewInput) {
  if (!isStudioTab(tab)) return false;
  const state = tab.state;
  if (typeof state !== "object" || state === null || Array.isArray(state)) return false;
  if (state.serviceScriptName !== input.serviceScriptName) return false;
  if (matchesPendingPreview(state, input)) return true;
  if (input.remoteApp) {
    const existing = readRemoteAppTarget((state as Record<string, unknown>).remoteApp);
    return (
      existing !== null &&
      existing.serverId === input.remoteApp.serverId &&
      existing.sourceId === input.remoteApp.sourceId
    );
  }
  return (
    (input.previewTarget
      ? state.previewTargetId === input.previewTarget.id
      : !state.previewTargetId) &&
    (input.remoteTarget
      ? typeof state.remoteStudio === "object" &&
        state.remoteStudio !== null &&
        !Array.isArray(state.remoteStudio) &&
        state.remoteStudio.serverId === input.remoteTarget.serverId &&
        state.remoteStudio.workspaceId === input.remoteTarget.workspaceId &&
        state.remoteStudio.scriptName === input.remoteTarget.scriptName &&
        state.remoteStudio.initialPath === input.remoteTarget.initialPath
      : state.serviceUrl === input.url)
  );
}

function studioPreviewHost(tab: WorkspaceTab): string | null {
  if (!isStudioTab(tab)) return null;
  const state = tab.state;
  if (typeof state !== "object" || state === null || Array.isArray(state)) return null;
  const remote = (state as Record<string, unknown>).remoteStudio;
  if (typeof remote !== "object" || remote === null || Array.isArray(remote)) return null;
  const serverId = (remote as Record<string, unknown>).serverId;
  return typeof serverId === "string" && serverId.length > 0 ? serverId : null;
}

/**
 * Closes every studio tab opened for a host's remote workspace. Compact and
 * desktop web keep the preview alive in the layout, so a host leaving the
 * mobile selection must not leave its tab running. Native creates no tabs.
 */
export function closeStudioPreviewsForHost(serverId: string): number {
  const targets: { workspaceKey: string; tabId: string }[] = [];
  const store = useWorkspaceLayoutStore.getState();
  for (const [workspaceKey, layout] of Object.entries(store.layoutByWorkspace)) {
    for (const tab of collectAllTabs(layout.root)) {
      if (studioPreviewHost(tab) === serverId) targets.push({ workspaceKey, tabId: tab.tabId });
    }
  }
  for (const target of targets) {
    useWorkspaceLayoutStore.getState().closeTab(target.workspaceKey, target.tabId);
  }
  return targets.length;
}

function createStudioTab(input: OpenStudioPreviewInput, sourcePaneId: string) {
  const store = useWorkspaceLayoutStore.getState();
  const { browserId } = createWorkspaceBrowser({
    initialUrl:
      input.awaitingStart || input.remoteTarget || input.remoteApp ? "about:blank" : input.url,
  });
  useBrowserStore
    .getState()
    .setBrowserViewport(
      browserId,
      input.previewTarget?.viewport ?? createFixedBrowserViewport(390, 844),
    );
  const state: Record<string, JsonValue> = { ambleView: "studio" };
  if (input.serviceScriptName !== undefined) state.serviceScriptName = input.serviceScriptName;
  if (input.previewTarget) {
    state.previewTargetId = input.previewTarget.id;
    state.previewTargetName = input.previewTarget.name;
    state.previewViewport = input.previewTarget.viewport as JsonValue;
  }
  if (input.awaitingStart) state.awaitingStart = true;
  else if (input.remoteApp) state.remoteApp = input.remoteApp as unknown as JsonValue;
  else if (input.remoteTarget) state.remoteStudio = input.remoteTarget as JsonValue;
  else state.serviceUrl = input.url;
  const studioTabId =
    store.openTab({
      workspaceKey: input.workspaceKey,
      target: { kind: "browser", browserId },
      intent: input.focus === false ? "background" : "new",
      placement: { mode: "pane", paneId: sourcePaneId },
      state,
    }) ?? undefined;
  // Background insertion retains focus; attach the view metadata through the layout owner.
  if (studioTabId && input.focus === false)
    store.setTabState(input.workspaceKey, studioTabId, state);
  return studioTabId;
}

export function openStudioPreview(input: OpenStudioPreviewInput): void | Promise<void> {
  if (Platform.OS !== "web") {
    if (!input.remoteTarget) return Promise.reject(new Error("PREVIEW_REMOTE_TARGET_REQUIRED"));
    const { initialPath, ...remote } = input.remoteTarget;
    return openRemotePreview(remote, {
      expanded: true,
      ...(initialPath || input.serviceScriptName ? { initialPath: initialPath ?? "/" } : {}),
      ...(input.replaceExisting || input.previewTarget || input.serviceScriptName
        ? { replaceExisting: true }
        : {}),
    });
  }
  const store = useWorkspaceLayoutStore.getState();
  const tabs = store.getWorkspaceTabs(input.workspaceKey);
  const existing = input.alwaysNew ? undefined : tabs.find((tab) => matchesPreview(tab, input));
  // Open like any other tab: in the focused pane, without forcing a split or moving the chat.
  const layout = store.layoutByWorkspace[input.workspaceKey];
  const sourcePaneId = layout?.focusedPaneId ?? DEFAULT_PANE_ID;
  const studioTabId = existing?.tabId ?? createStudioTab(input, sourcePaneId);
  if (!studioTabId) return;
  applyPreviewTarget(input.workspaceKey, studioTabId, input.previewTarget);
  const opened = store
    .getWorkspaceTabs(input.workspaceKey)
    .find((tab) => tab.tabId === studioTabId);
  if (opened) input.onOpened?.(opened);
  if (input.focus !== false) {
    store.focusTab(input.workspaceKey, studioTabId);
    input.onSelected?.();
  }
  return waitForStudioSelection(input, studioTabId);
}

/**
 * Opens the app/agent split without starting the workspace's preview service.
 * The pane shows its Script/Native chooser and waits for an explicit start.
 * Explicit app launches open a loading desktop tab while their services start.
 */
export function openDeferredPreview(input: {
  workspaceKey: string;
  isCompact: boolean;
  onSelected?: () => void;
}): void {
  void openStudioPreview({
    workspaceKey: input.workspaceKey,
    url: "about:blank",
    isCompact: input.isCompact,
    alwaysNew: true,
    awaitingStart: true,
    ...(input.onSelected ? { onSelected: input.onSelected } : {}),
  });
}

/** The size the person last chose for this view here, otherwise the view's own size. */
function chosenViewViewport(workspaceKey: string, target: PreviewTarget) {
  const workspace = parseWorkspaceTabPersistenceKey(workspaceKey);
  if (!workspace) return target.viewport;
  const saved = rememberedPreviewSize(useBrowserStore.getState().previewSizesByKey, {
    key: previewSizeKey(workspace.serverId, workspace.workspaceId, target.id),
    viewViewport: target.viewport,
  });
  return saved?.viewport ?? target.viewport;
}

function applyPreviewTarget(workspaceKey: string, studioTabId: string, target?: PreviewTarget) {
  const store = useWorkspaceLayoutStore.getState();
  if (target) {
    const tab = useWorkspaceLayoutStore
      .getState()
      .getWorkspaceTabs(workspaceKey)
      .find((entry) => entry.tabId === studioTabId);
    if (tab?.target.kind === "browser")
      useBrowserStore
        .getState()
        .setBrowserViewport(tab.target.browserId, chosenViewViewport(workspaceKey, target));
    if (tab?.state && typeof tab.state === "object" && !Array.isArray(tab.state))
      store.setTabState(workspaceKey, studioTabId, {
        ...tab.state,
        previewTargetName: target.name,
        previewViewport: target.viewport,
      });
  }
}

function waitForStudioSelection(input: OpenStudioPreviewInput, studioTabId: string) {
  if (input.waitUntilLoaded) {
    const target = useWorkspaceLayoutStore
      .getState()
      .getWorkspaceTabs(input.workspaceKey)
      .find((tab) => tab.tabId === studioTabId)?.target;
    if (target?.kind === "browser")
      return waitForPreviewDocument({
        read: () => useBrowserStore.getState().browsersById[target.browserId],
        readFailure: () => getPreviewSessionFailure(target.browserId),
        isActive: input.waitUntilLoaded,
        onSlow: input.onSlowLoad,
      }).then(() => {
        // Apps launches select Studio again at completion: workspace hydration or
        // agent updates during loading must not choose the view we reveal.
        if (input.waitUntilLoaded?.()) {
          useWorkspaceLayoutStore.getState().focusTab(input.workspaceKey, studioTabId);
        }
        return undefined;
      });
  }
}
