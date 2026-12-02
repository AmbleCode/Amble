import { createWorkspaceBrowser } from "@/desktop/browser/store";
import { FOCUSED_PANE_PLACEMENT, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";

/**
 * Opens a URL in the desktop in-app browser as a new focused workspace tab.
 *
 * The browser pane is desktop-only, so callers gate on `getIsElectron()` before
 * offering this. Shared by the workspace screen and link menus so both open a
 * tab the same way.
 */
export function openUrlInBrowserTab(input: {
  workspaceKey: string;
  url: string;
  profileId?: string;
}): void {
  const { browserId } = createWorkspaceBrowser({
    initialUrl: input.url,
    profileId: input.profileId,
  });
  useWorkspaceLayoutStore.getState().openTab({
    workspaceKey: input.workspaceKey,
    target: { kind: "browser", browserId },
    intent: "reveal",
    placement: FOCUSED_PANE_PLACEMENT,
  });
}
