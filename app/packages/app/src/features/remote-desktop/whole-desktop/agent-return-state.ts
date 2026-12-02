import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import type { ActiveWorkspaceSelection } from "@/stores/last-workspace-selection";
import {
  captureDesktopAgentReturnTarget,
  desktopAgentReturnTargetAvailable,
  type DesktopAgentReturnTarget,
} from "./agent-return-target";

function authorized(selection: ActiveWorkspaceSelection | null): boolean {
  if (!selection) return false;
  const session = useSessionStore.getState().sessions[selection.serverId];
  return Boolean(
    session?.serverInfo?.permissions?.includes("workspace.write") &&
    session.workspaces.has(selection.workspaceId),
  );
}

export function captureDesktopAgentReturnState(
  serverId: string,
  selection: ActiveWorkspaceSelection | null,
) {
  const layout = selection
    ? useWorkspaceLayoutStore.getState().layoutByWorkspace[
        `${selection.serverId}:${selection.workspaceId}`
      ]
    : undefined;
  return captureDesktopAgentReturnTarget(serverId, selection, layout, authorized(selection));
}

export function canReturnToDesktopAgent(serverId: string, target: DesktopAgentReturnTarget | null) {
  const layout = target
    ? useWorkspaceLayoutStore.getState().layoutByWorkspace[
        `${target.serverId}:${target.workspaceId}`
      ]
    : undefined;
  return desktopAgentReturnTargetAvailable(serverId, target, layout, authorized(target));
}
