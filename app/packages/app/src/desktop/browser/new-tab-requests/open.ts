import { createWorkspaceBrowser } from "@/desktop/browser/store";
import { FOCUSED_PANE_PLACEMENT, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import type { BrowserNewTabRequest } from ".";

/** Opens what a page in an Amble browser tab asked to open in a new window. */
export async function openBrowserLinkRequest(input: {
  serverId: string;
  workspaceKey: string;
  request: BrowserNewTabRequest;
}): Promise<void> {
  const { browserId } = createWorkspaceBrowser({
    initialUrl: input.request.url,
    profileId: input.request.profileId,
  });
  useWorkspaceLayoutStore.getState().openTab({
    workspaceKey: input.workspaceKey,
    target: { kind: "browser", browserId },
    intent: "reveal",
    placement: FOCUSED_PANE_PLACEMENT,
  });
}
