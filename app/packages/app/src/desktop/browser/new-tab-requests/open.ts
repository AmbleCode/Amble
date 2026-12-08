import { readHostBrowserRouting } from "@/desktop/browser/proxy";
import {
  createWorkspaceBrowser,
  getBrowserRecord,
  resolveBrowserRoutingMode,
  type BrowserRecord,
} from "@/desktop/browser/store";
import {
  collectAllTabs,
  FOCUSED_PANE_PLACEMENT,
  findPaneContainingTab,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { openServiceUrl } from "@/utils/open-service-url";
import type { BrowserNewTabRequest } from ".";

/** Whether the tab's traffic goes through the workspace's computer rather than this one. */
function isRoutedThroughHost(serverId: string, source: BrowserRecord | null): boolean {
  // Named profiles keep their own session on this computer.
  if (source?.profileId && source.profileId !== "default") return false;
  const isRemoteHost = readHostBrowserRouting(serverId).kind === "remote";
  return resolveBrowserRoutingMode(source, isRemoteHost) === "host";
}

function sourcePanePlacement(workspaceKey: string, sourceBrowserId: string) {
  const root = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]?.root;
  if (!root) return FOCUSED_PANE_PLACEMENT;
  const tab = collectAllTabs(root).find(
    (entry) => entry.target.kind === "browser" && entry.target.browserId === sourceBrowserId,
  );
  const pane = tab ? findPaneContainingTab(root, tab.tabId) : null;
  return pane ? { mode: "pane" as const, paneId: pane.id } : FOCUSED_PANE_PLACEMENT;
}

/**
 * Opens what a page in an Amble browser tab asked to open in a new window. A person's click
 * follows the saved link setting (Settings > Browser). These stay in Amble whatever it says:
 * an explicit "Open Link in New Tab", a window a page opened on its own, an agent's tab, and
 * a tab routed through another computer, which the default browser could not route.
 */
export async function openBrowserLinkRequest(input: {
  serverId: string;
  workspaceKey: string;
  request: BrowserNewTabRequest;
}): Promise<void> {
  const { serverId, workspaceKey, request } = input;
  const source = getBrowserRecord(request.sourceBrowserId);
  const routed = isRoutedThroughHost(serverId, source);

  const openInAmble = (url: string) => {
    const { browserId } = createWorkspaceBrowser({
      initialUrl: url,
      profileId: source?.profileId ?? request.profileId,
      profileSlug: source?.profileSlug,
      routingMode: routed ? "host" : source?.routingMode,
      createdByAgentId: source?.createdByAgentId,
    });
    useWorkspaceLayoutStore.getState().openTab({
      workspaceKey,
      target: { kind: "browser", browserId },
      intent: request.background ? "background" : "reveal",
      placement: sourcePanePlacement(workspaceKey, request.sourceBrowserId),
    });
  };

  const followsSetting =
    request.userInitiated &&
    !request.inApp &&
    !routed &&
    !source?.createdByAgentId &&
    /^https?:/i.test(request.url);
  if (!followsSetting) {
    openInAmble(request.url);
    return;
  }
  await openServiceUrl(request.url, { openInApp: openInAmble, serverId });
}
