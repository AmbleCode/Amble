import { useCallback, useMemo, useSyncExternalStore } from "react";
import { getHostRuntimeStore, isHostRuntimeConnected, useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import {
  useSidebarWorkspacesList,
  type SidebarProjectEntry,
} from "@/hooks/use-sidebar-workspaces-list";
import { useSidebarWorkspaceEntries } from "@/hooks/use-sidebar-workspace-entries";
import { useSessionStore } from "@/stores/session-store";
import {
  countAttentionAgentsByStateForWorkspaces,
  buildActivityItems,
  type ActivityAttentionBreakdown,
} from "@/features/navigation/activity/count";
import { useProjectIcons } from "@/projects/icons";
import { createProjectIconTarget } from "@/projects/icon-target";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useMobileHostSelection } from "@/stores/mobile-host-selection-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { createLibraryDirectorySelector, type LibraryDirectoryHost } from "./directory-selection";
import { buildLibraryConversationTitles } from "./conversation-titles";
import {
  buildLibraryProjects,
  botsOnlyWorkspaceKeys,
  withoutBotsWorkspaces,
  resolveLibraryHostFilters,
  scopeLibraryProjects,
  type LibraryProjectView,
} from "./model";

/**
 * Subscribes to the connection status of every host currently in the projection and
 * returns the online subset. The snapshot is a joined string so `useSyncExternalStore`
 * gets a stable value; the set is rebuilt only when membership changes.
 */
function useOnlineServerIds(serverIds: readonly string[]): ReadonlySet<string> {
  const store = getHostRuntimeStore();
  const key = serverIds.join("\u0000");
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const ids = key ? key.split("\u0000") : [];
      const releases = ids.map((serverId) => store.subscribe(serverId, onStoreChange));
      return () => releases.forEach((release) => release());
    },
    [key, store],
  );
  const getSnapshot = useCallback(
    () =>
      (key ? key.split("\u0000") : [])
        .filter((serverId) => isHostRuntimeConnected(store.getSnapshot(serverId)))
        .join("\u0000"),
    [key, store],
  );
  const onlineKey = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => new Set(onlineKey ? onlineKey.split("\u0000") : []), [onlineKey]);
}

/**
 * Per-project attention from the shared Activity counting unit, read from the same session
 * agent directory the sidebar and Activity use. Stream-only updates never rebuild these counts.
 */
function useAttentionByViewKey(
  projects: readonly SidebarProjectEntry[],
  directory: readonly LibraryDirectoryHost[],
): ReadonlyMap<string, ActivityAttentionBreakdown> {
  return useMemo(() => {
    const result = new Map<string, ActivityAttentionBreakdown>();
    const hosts = new Map(directory.map((host) => [host.serverId, host]));
    for (const project of projects) {
      const workspaceIdsByServer = new Map<string, Set<string>>();
      const projectIdsByServer = new Map<string, Set<string>>();
      for (const host of project.hosts) {
        const ids = projectIdsByServer.get(host.serverId) ?? new Set<string>();
        ids.add(host.projectId);
        projectIdsByServer.set(host.serverId, ids);
      }
      for (const placement of project.workspaces) {
        const ids = workspaceIdsByServer.get(placement.serverId) ?? new Set<string>();
        ids.add(placement.workspaceId);
        workspaceIdsByServer.set(placement.serverId, ids);
      }
      let total = 0;
      let needsInput = 0;
      let failed = 0;
      let ready = 0;
      for (const [serverId, projectIds] of projectIdsByServer) {
        const session = hosts.get(serverId);
        if (!session) continue;
        const breakdown = countAttentionAgentsByStateForWorkspaces({
          agents: session.agents,
          workspaceIds: workspaceIdsByServer.get(serverId) ?? new Set<string>(),
          projectIds,
        });
        total += breakdown.total;
        needsInput += breakdown.needsInput;
        failed += breakdown.failed;
        ready += breakdown.ready;
      }
      result.set(project.viewKey, { total, needsInput, failed, ready });
    }
    return result;
  }, [directory, projects]);
}

export interface LibraryData {
  projects: LibraryProjectView[];
  iconDataByViewKey: ReadonlyMap<string, string | null>;
  hostNamesByServerId: ReadonlyMap<string, string>;
  allProjects: LibraryProjectView[];
  isLoading: boolean;
  isInitialLoad: boolean;
  isRevalidating: boolean;
  hasHosts: boolean;
  refreshAll: () => void;
}

/**
 * The Library data adapter. It reads the existing sidebar workspace projection and
 * project icons; it does not open a second session store subscription or a parallel
 * project catalog.
 */
export function useLibraryData(desktopServerId: string | null = null): LibraryData {
  const isCompact = useIsCompactFormFactor();
  const mobileServerIds = useMobileHostSelection((state) => state.serverIds);
  const hostFilters = useMemo(
    () => resolveLibraryHostFilters({ isCompact, mobileServerIds, desktopServerId }),
    [isCompact, mobileServerIds, desktopServerId],
  );

  const list = useSidebarWorkspacesList({ hostFilters });
  const scopedProjects = useMemo(
    () =>
      scopeLibraryProjects(list.projects, !isCompact && desktopServerId ? [desktopServerId] : []),
    [list.projects, isCompact, desktopServerId],
  );
  const entries = useSidebarWorkspaceEntries(list.workspacePlacements);
  const hosts = useHosts();
  // The explicit user-controlled project preference. It orders the Library and is never
  // written by it; the sidebar remains the owner of pinning and drag order.
  const pinnedViewKeys = useSidebarOrderStore((state) => state.pinnedProjectKeys);

  const hostServerIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const onlineServerIds = useOnlineServerIds(hostServerIds);
  const hostNamesByServerId = useMemo(
    () => new Map(hosts.map((host) => [host.serverId, hostDisplayName(host)])),
    [hosts],
  );

  const directoryServerIds = useMemo(
    () =>
      Array.from(
        new Set(scopedProjects.flatMap((project) => project.hosts.map((host) => host.serverId))),
      ),
    [scopedProjects],
  );
  const selectDirectory = useMemo(
    () => createLibraryDirectorySelector(directoryServerIds),
    [directoryServerIds],
  );
  const directory = useSessionStore(selectDirectory);
  const showBackground = useSidebarViewStore((state) => state.showBackground);
  const visibleProjects = useMemo(
    () =>
      showBackground
        ? scopedProjects
        : withoutBotsWorkspaces(scopedProjects, botsOnlyWorkspaceKeys(directory)),
    [showBackground, scopedProjects, directory],
  );
  const attentionByViewKey = useAttentionByViewKey(visibleProjects, directory);
  const workingByViewKey = useMemo(() => {
    const items = buildActivityItems(directory).filter((item) => item.state === "running");
    const result = new Map<string, number>();
    for (const project of visibleProjects) {
      const projectHostKeys = new Set(
        project.hosts.map((host) => `${host.serverId}\u0000${host.projectId}`),
      );
      result.set(
        project.viewKey,
        items.filter((item) => projectHostKeys.has(`${item.serverId}\u0000${item.projectId}`))
          .length,
      );
    }
    return result;
  }, [visibleProjects, directory]);
  const conversationTitlesByWorkspaceKey = useMemo(
    () => buildLibraryConversationTitles(list.workspacePlacements, directory),
    [list.workspacePlacements, directory],
  );

  const allProjects = useMemo(
    () =>
      buildLibraryProjects({
        projects: visibleProjects,
        entries,
        onlineServerIds,
        attentionByViewKey,
        conversationTitlesByWorkspaceKey,
        workingByViewKey,
        pinnedViewKeys,
      }),
    [
      attentionByViewKey,
      conversationTitlesByWorkspaceKey,
      workingByViewKey,
      entries,
      visibleProjects,
      onlineServerIds,
      pinnedViewKeys,
    ],
  );

  const iconTargets = useMemo(
    () =>
      visibleProjects.flatMap((project) => {
        const targets = project.hosts.map((host) =>
          createProjectIconTarget({
            projectViewKey: project.viewKey,
            placement: {
              serverId: host.serverId,
              projectId: host.projectId,
              iconWorkingDir: host.iconWorkingDir,
            },
          }),
        );
        return targets.filter((target) => target !== null);
      }),
    [visibleProjects],
  );
  const iconDataByViewKey = useProjectIcons({ projects: iconTargets });

  return useMemo(
    () => ({
      projects: allProjects,
      allProjects,
      iconDataByViewKey,
      hostNamesByServerId,
      isLoading: list.isLoading,
      isInitialLoad: list.isInitialLoad,
      isRevalidating: list.isRevalidating,
      hasHosts: hosts.length > 0,
      refreshAll: list.refreshAll,
    }),
    [
      allProjects,
      iconDataByViewKey,
      hostNamesByServerId,
      list.isLoading,
      list.isInitialLoad,
      list.isRevalidating,
      list.refreshAll,
      hosts.length,
    ],
  );
}
