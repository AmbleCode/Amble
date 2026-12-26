import { useMemo } from "react";
import { useHosts } from "@/runtime/host-runtime";
import { useSidebarWorkspacesList } from "@/hooks/use-sidebar-workspaces-list";
import { useSessionStore } from "@/stores/session-store";
import { useHydratedWorkspaceServerIds } from "@/stores/session-store-hooks";
import { createLibraryDirectorySelector } from "@/features/navigation/library/directory-selection";
import { botsOnlyWorkspaceKeys, withoutBotsWorkspaces } from "@/features/navigation/library/model";

const EVERY_COMPUTER: readonly string[] = [];

/**
 * True only once every saved computer has sent its workspaces and none of them has a project.
 * Cached copies and computers that have not answered keep it false, so the start tiles never
 * flash ahead of the project list. The Library's computer filters do not apply here.
 */
export function useHasNoProjects(): boolean {
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const { projects } = useSidebarWorkspacesList({ hostFilters: EVERY_COMPUTER });
  const answeredServerIds = useHydratedWorkspaceServerIds(serverIds);
  const selectDirectory = useMemo(() => createLibraryDirectorySelector(serverIds), [serverIds]);
  const directory = useSessionStore(selectDirectory);
  const listed = useMemo(
    () => withoutBotsWorkspaces(projects, botsOnlyWorkspaceKeys(directory)),
    [projects, directory],
  );
  return serverIds.length > 0 && answeredServerIds.length === serverIds.length && !listed.length;
}
