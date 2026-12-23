import { useMemo } from "react";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { collectAllTabs } from "@/stores/workspace-layout-actions";
import type { DesktopAgentReturnTarget } from "@/features/remote-desktop/whole-desktop/agent-return-target";
import { agentOfTab, type VoiceAgentRef } from "./targets";

/** The chat a viewer was opened from: the watched agent, else the tab it can return to. */
export function useViewerAgentContext(
  viewedServerId: string,
  watchAgentId: string | undefined,
  returnTarget: DesktopAgentReturnTarget | null | undefined,
): VoiceAgentRef | null {
  const layout = useWorkspaceLayoutStore((state) =>
    returnTarget
      ? state.layoutByWorkspace[`${returnTarget.serverId}:${returnTarget.workspaceId}`]
      : undefined,
  );
  return useMemo(() => {
    if (watchAgentId) return { serverId: viewedServerId, agentId: watchAgentId };
    if (!returnTarget || !layout) return null;
    return agentOfTab(returnTarget.serverId, collectAllTabs(layout.root), returnTarget.tabId);
  }, [viewedServerId, watchAgentId, returnTarget, layout]);
}
