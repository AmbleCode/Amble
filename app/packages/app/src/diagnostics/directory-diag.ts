import { useSessionStore } from "@/stores/session-store";
import { selectWorkspaceStructureProjects } from "@/stores/session-store-hooks/selectors";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useLibraryView } from "@/components/sidebar/library-view";

/**
 * A read-only snapshot of what the workspace directory holds and what the sidebar drew, for support.
 * It returns counts and ids only (no names, paths, messages or credentials). The desktop shell reads
 * it when started with AMBLE_DIAG_OUT; nothing calls it otherwise.
 */
export function readDirectoryDiagnostics(): unknown {
  const sessions = useSessionStore.getState().sessions as Record<
    string,
    {
      workspaces?: Map<string, { projectId?: string }>;
      projects?: Map<string, unknown>;
      hasHydratedWorkspaces?: boolean;
      agents?: Map<string, unknown>;
    }
  >;
  const servers: Record<string, unknown> = {};
  for (const [serverId, session] of Object.entries(sessions)) {
    const workspaces = session.workspaces ? [...session.workspaces.values()] : [];
    const projectIds = new Set(session.projects ? [...session.projects.keys()] : []);
    servers[serverId] = {
      workspaces: workspaces.length,
      projects: projectIds.size,
      hydratedWorkspaces: session.hasHydratedWorkspaces ?? null,
      agents: session.agents?.size ?? null,
      workspacesWithKnownProject: workspaces.filter(
        (workspace) => workspace.projectId && projectIds.has(workspace.projectId),
      ).length,
    };
  }
  // The pure pipeline over this live state, and the view settings that shape the sidebar.
  let structure: unknown = null;
  try {
    const state = useSessionStore.getState();
    structure = selectWorkspaceStructureProjects(state, Object.keys(state.sessions), undefined).map(
      (project) => ({
        key: project.viewKey.slice(0, 40),
        workspaces: project.workspaceKeys.length,
      }),
    );
  } catch (error) {
    structure = `error: ${String(error)}`;
  }
  const view = useSidebarViewStore.getState() as unknown as Record<string, unknown>;
  const settings = {
    showBackground: view.showBackground,
    workspaceSort: view.workspaceSort,
    groupMode: view.groupMode,
    hostFilters: Array.isArray(view.hostFilters) ? view.hostFilters.length : null,
    projectFilters: Array.isArray(view.projectFilters) ? view.projectFilters.length : null,
    labelFilter: view.labelFilter ?? null,
    libraryView: useLibraryView.getState().view,
  };
  const count = (selector: string) => document.querySelectorAll(selector).length;
  return {
    servers,
    structure,
    settings,
    dom: {
      projectRows: count('[data-testid^="sidebar-project-row-"]'),
      workspaceRows: count('[data-testid^="sidebar-workspace-row-"]'),
      emptyProjectNewRows: count('[data-testid^="sidebar-project-new-"]'),
    },
    at: new Date().toISOString(),
  };
}

/** Publishes the diagnostics snapshot on the window for the desktop shell's support capture. */
export function installDirectoryDiagnostics(): void {
  if (typeof window !== "undefined") {
    (window as unknown as { __ambleDiag?: () => unknown }).__ambleDiag = readDirectoryDiagnostics;
  }
}
