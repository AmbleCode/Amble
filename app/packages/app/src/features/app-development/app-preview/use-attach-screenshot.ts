import { useCallback } from "react";
import {
  getLastWorkspaceSelection,
  navigateToWorkspace,
} from "@/stores/navigation-active-workspace-store";
import { usePanelStore } from "@/stores/panel-store";
import { useToast } from "@/contexts/toast-context";
import { attachViewportScreenshot } from "./screenshot";

const ATTACH_FAILED = "PREVIEW_SCREENSHOT_FAILED · Unable to attach the screenshot. Try again.";

/** Attach a captured app viewport to the selected agent/draft, then reveal it. */
export function useAttachScreenshot() {
  const toast = useToast();
  return useCallback(
    async (serverId: string, workspaceId: string, dataUrl: string) => {
      const selection = JSON.stringify(getLastWorkspaceSelection());
      const isActive = () => JSON.stringify(getLastWorkspaceSelection()) === selection;
      try {
        const target = await attachViewportScreenshot({
          serverId,
          workspaceId,
          compact: true,
          isActive,
          capture: async () => dataUrl,
        });
        if (!target || !isActive()) return;
        navigateToWorkspace({ serverId, workspaceId, target });
        usePanelStore.getState().showMobileAgent();
        toast.show("Screenshot attached. Describe the problem, then send when ready.");
      } catch {
        if (isActive()) toast.error(ATTACH_FAILED);
      }
    },
    [toast],
  );
}
