import { useMemo } from "react";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { useSidebarWorkspacesList } from "@/hooks/use-sidebar-workspaces-list";
import { useSessionStore } from "@/stores/session-store";
import { useHydratedWorkspaceServerIds } from "@/stores/session-store-hooks";
import { createLibraryDirectorySelector } from "@/features/navigation/library/directory-selection";
import { botsOnlyWorkspaceKeys, withoutBotsWorkspaces } from "@/features/navigation/library/model";
import type { StartProjects } from "@/navigation/host-runtime-bootstrap";

const EVERY_COMPUTER: readonly string[] = [];

/**
 * "none" only once every saved computer has sent its workspaces and none of them has a project.
 * "pending" while that can still happen. A listed project, cached or fresh, and a computer that
 * cannot be reached are both "other". The Library's computer filters do not apply here.
 */
export function useStartProjects(): StartProjects {
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const { projects } = useSidebarWorkspacesList({ hostFilters: EVERY_COMPUTER });
  const answeredServerIds = useHydratedWorkspaceServerIds(serverIds);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const selectDirectory = useMemo(() => createLibraryDirectorySelector(serverIds), [serverIds]);
  const directory = useSessionStore(selectDirectory);
  const listed = useMemo(
    () => withoutBotsWorkspaces(projects, botsOnlyWorkspaceKeys(directory)),
    [projects, directory],
  );
  if (listed.length) return "other";
  const unanswered = serverIds.filter((serverId) => !answeredServerIds.includes(serverId));
  if (serverIds.length > 0 && unanswered.length === 0) return "none";
  const unreachable = unanswered.some((serverId) => {
    const status = statuses.get(serverId);
    return status === "offline" || status === "error";
  });
  return unreachable ? "other" : "pending";
}

/** Keeps the start tiles from flashing ahead of the project list. */
export function useHasNoProjects(): boolean {
  return useStartProjects() === "none";
}
