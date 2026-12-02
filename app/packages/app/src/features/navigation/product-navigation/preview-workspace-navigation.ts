import { useEffect } from "react";
import { subscribePreviewWorkspaceRequests } from "@/features/mobile-viewer/client-preview";
import { useLibraryView } from "@/components/sidebar/library-view";
import { usePanelStore } from "@/stores/panel-store";
import { useMobileToolsState } from "./tools-state";

export function usePreviewWorkspaceNavigation({
  active,
  serverId,
  workspaceId,
  onAgent,
}: {
  active: boolean;
  serverId: string;
  workspaceId: string;
  onAgent(): void;
}) {
  useEffect(
    () =>
      subscribePreviewWorkspaceRequests((request) => {
        if (
          request.action === "screenshot" ||
          request.action === "capture" ||
          !active ||
          request.serverId !== serverId ||
          request.workspaceId !== workspaceId
        )
          return;
        // Library switches the in-place mobile panel. Agent arrives after the viewer has
        // already left the preview, so it opens the standard running agent. Only the explicit
        // "tools" action opens the workspace tools sheet.
        if (request.action === "library") {
          useLibraryView.getState().setView("library");
          usePanelStore.getState().showMobileAgentList();
          return;
        }
        usePanelStore.getState().showMobileAgent();
        onAgent();
        if (request.action === "tools") useMobileToolsState.getState().open(serverId, workspaceId);
      }),
    [active, serverId, workspaceId, onAgent],
  );
}
