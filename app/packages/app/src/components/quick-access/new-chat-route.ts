import { buildNewWorkspaceRoute } from "@/utils/host-routes";

export interface NewChatContext {
  activeServerId: string | null;
  /** The open chat's project, when a new chat may be started from it. */
  activeProject: { sourceDirectory: string; projectId: string } | null;
  preferredServerId: string | null;
  knownServerIds: readonly string[];
}

/**
 * The New Chat route behind Home, New Chat, the keyboard shortcut and the command center. The
 * computer picked in the Quick Access Bar wins over the open chat's computer, which stays where it
 * is. A pick that has left the registry is ignored.
 */
export function resolveNewChatRoute(context: NewChatContext) {
  const { activeServerId, activeProject, preferredServerId, knownServerIds } = context;
  if (
    preferredServerId !== null &&
    preferredServerId !== activeServerId &&
    knownServerIds.includes(preferredServerId)
  ) {
    return buildNewWorkspaceRoute({ serverId: preferredServerId });
  }
  if (!activeServerId) return buildNewWorkspaceRoute();
  return buildNewWorkspaceRoute({ serverId: activeServerId, ...activeProject });
}
