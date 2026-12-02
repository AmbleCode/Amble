import { join } from "node:path";
import type {
  EnvironmentConnection,
  EnvironmentScope,
} from "@getpaseo/protocol/workspace-environments";
import { EnvironmentConnectionSchema } from "@getpaseo/protocol/workspace-environments";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { createExternalProcessEnv } from "../../../server/paseo-env.js";
import { EnvironmentError } from "./errors.js";
import { createWorkspaceEnvironmentHost } from "./integration.js";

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

/** One host lifecycle for workspace environments; request authority is supplied per session. */
export function createWorkspaceEnvironmentsHostForRegistries(options: {
  hostHome: string;
  projects: Pick<ProjectRegistry, "get">;
  workspaces: Pick<WorkspaceRegistry, "get">;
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
  return createWorkspaceEnvironmentHost({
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
        if (!EnvironmentConnectionSchema.safeParse(descriptor).success)
          throw new EnvironmentError("ENVIRONMENT_CONNECTION_FAILED");
      },
    },
    environment: async () => recipeProcessEnvironment(options.environment ?? process.env),
  });
}
export type WorkspaceEnvironmentsHost = ReturnType<
  typeof createWorkspaceEnvironmentsHostForRegistries
>;

/** Optional tools fail closed without preventing the daemon's existing workflows. */
export async function initializeWorkspaceEnvironmentsHost(
  options: Parameters<typeof createWorkspaceEnvironmentsHostForRegistries>[0],
  onUnavailable: () => void,
): Promise<WorkspaceEnvironmentsHost | undefined> {
  let host: WorkspaceEnvironmentsHost | undefined;
  try {
    host = createWorkspaceEnvironmentsHostForRegistries(options);
    await host.initialize();
    return host;
  } catch {
    await host?.dispose().catch(() => undefined);
    onUnavailable();
    return undefined;
  }
}
