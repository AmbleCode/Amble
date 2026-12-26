import { useMemo } from "react";
import { canCreateWorktreeForProjectKind } from "@/projects/host-projects";
import { useHostFeature } from "@/runtime/host-features";
import { useHosts } from "@/runtime/host-runtime";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { usePreferredComputer } from "@/stores/preferred-computer-store";
import { useWorkspace } from "@/stores/session-store-hooks";
import { resolveNewChatRoute } from "./new-chat-route";

/** The existing New Chat flow's route, for the current screen and picked computer. */
export function useNewChatRoute() {
  const selection = useActiveWorkspaceSelection();
  const activeServerId = selection?.serverId ?? null;
  const workspace = useWorkspace(activeServerId, selection?.workspaceId ?? null);
  const supportsMultiplicity = useHostFeature(activeServerId, "workspaceMultiplicity");
  const preferredServerId = usePreferredComputer((state) => state.serverId);
  const hosts = useHosts();
  const canUseProject = Boolean(
    workspace && (supportsMultiplicity || canCreateWorktreeForProjectKind(workspace.projectKind)),
  );

  return useMemo(
    () =>
      resolveNewChatRoute({
        activeServerId,
        activeProject:
          workspace && canUseProject && workspace.projectRootPath && workspace.projectId
            ? { sourceDirectory: workspace.projectRootPath, projectId: workspace.projectId }
            : null,
        preferredServerId,
        knownServerIds: hosts.map((host) => host.serverId),
      }),
    [activeServerId, canUseProject, hosts, preferredServerId, workspace],
  );
}
