import { join } from "node:path";
import type {
  EnvironmentConnection,
  EnvironmentScope,
} from "@getpaseo/protocol/workspace-environments";
import { EnvironmentConnectionSchema } from "@getpaseo/protocol/workspace-environments";
import { createArtifactsService } from "../../agent-session/artifacts/index.js";
import { createWorkspaceBoardService } from "../../work-tracking/workspace-board/index.js";
import { createWorktreeRelationshipsService } from "../worktree-relationships/index.js";
import { createWorkspaceCardActivityPort } from "./card-activity.js";
import {
  createWorkspaceEnvironmentHost,
  EnvironmentError,
} from "../workspace-environments/index.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { createExternalProcessEnv } from "../../../server/paseo-env.js";

/** Commands receive only the existing tool/OS environment, never ambient account credentials. */
export function recipeProcessEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const allowed = new Set([
    "PATH",
    "PATHEXT",
    "SYSTEMROOT",
    "WINDIR",
    "COMSPEC",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMDATA",
    "PROGRAMFILES",
    "PROGRAMFILES(X86)",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "TERM",
    "SHELL",
  ]);
  return createExternalProcessEnv(
    Object.fromEntries(Object.entries(source).filter(([key]) => allowed.has(key.toUpperCase()))),
  );
}

/** One host lifecycle; request-specific authority is supplied by the Session adapter. */
export function createWorkspaceManagementHost(options: {
  hostHome: string;
  projects: Pick<ProjectRegistry, "get">;
  workspaces: Pick<WorkspaceRegistry, "get" | "listAll">;
  environment?: NodeJS.ProcessEnv;
}) {
  async function resolve(scope: EnvironmentScope) {
    const workspace = await options.workspaces.get(scope.workspaceId);
    if (!workspace || workspace.archivedAt || workspace.projectId !== scope.projectId)
      throw new EnvironmentError("ENVIRONMENT_DENIED");
    const project = await options.projects.get(scope.projectId);
    if (!project || project.archivedAt) throw new EnvironmentError("ENVIRONMENT_DENIED");
    // A worktree uses its own version of the recipe, inside the approved project directory.
    return { repositoryRoot: workspace.cwd, workspaceDirectory: workspace.cwd };
  }
  const environments = createWorkspaceEnvironmentHost({
    runtimeDirectory: join(options.hostHome, "workspace-environments"),
    repository: {
      resolve,
      authorizeWrite: async (scope) => {
        await resolve(scope);
        return true;
      },
    },
    connections: {
      async validate(scope: EnvironmentScope, descriptor: EnvironmentConnection) {
        await resolve(scope);
        // Admission of a descriptor is not proof of a saved client connection or connectivity.
        // The existing client connection owner performs those checks on explicit Connect.
        if (!EnvironmentConnectionSchema.safeParse(descriptor).success)
          throw new EnvironmentError("ENVIRONMENT_CONNECTION_FAILED");
      },
    },
    environment: async () => recipeProcessEnvironment(options.environment ?? process.env),
  });
  const workspaces = {
    // Boards, card activity and relationships are organised by project.
    get: async (id: string) => {
      const workspace = await options.workspaces.get(id);
      const projectId = workspace?.projectId;
      return workspace && projectId ? { ...workspace, projectId } : null;
    },
    listProject: async (projectId: string) =>
      (await options.workspaces.listAll()).filter(
        (workspace): workspace is typeof workspace & { projectId: string } =>
          workspace.projectId === projectId && !workspace.archivedAt,
      ),
  };
  const board = createWorkspaceBoardService({
    hostHome: options.hostHome,
    workspaces,
    cardActivity: createWorkspaceCardActivityPort({ workspaces: options.workspaces }),
  });
  // One host-shared artifacts service; sessions only supply authority per request.
  const artifacts = createArtifactsService({ hostHome: options.hostHome });
  const relationships = createWorktreeRelationshipsService({
    hostHome: options.hostHome,
    workspaces,
  });
  return {
    board,
    artifacts,
    relationships,
    environments,
    initialize: () => environments.initialize(),
    dispose: () => environments.dispose(),
  };
}
export type WorkspaceManagementHost = ReturnType<typeof createWorkspaceManagementHost>;

/** Optional workspace tools fail closed without preventing the daemon's existing workflows. */
export async function initializeWorkspaceManagementHost(
  options: Parameters<typeof createWorkspaceManagementHost>[0],
  onUnavailable: () => void,
): Promise<WorkspaceManagementHost | undefined> {
  let host: WorkspaceManagementHost | undefined;
  try {
    host = createWorkspaceManagementHost(options);
    await host.initialize();
    return host;
  } catch {
    await host?.dispose().catch(() => undefined);
    onUnavailable();
    return undefined;
  }
}
