import { createGitPolicySource } from "./policy-source.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { ProjectPolicyCapabilities } from "./registry-capabilities.js";
import type { RemoteProtectionStore } from "./remote-protection.js";

interface Ports {
  projects: Pick<ProjectRegistry, "get" | "subscribeToMutations"> &
    Pick<ProjectPolicyCapabilities, "readRemoteProtection" | "compareAndSetRemoteProtection">;
  workspaces: Pick<WorkspaceRegistry, "get" | "subscribeToMutations">;
  active(): boolean;
  owner(): boolean;
}
function denied(): never {
  throw new Error("GIT_TOOLS_OWNER_REQUIRED");
}
function unavailable(): never {
  throw new Error("GIT_TOOLS_REMOTE_PROTECTION_SOURCE_UNAVAILABLE");
}

/** Session composes its actual registries and live Owner/generation checks. */
export function createRemoteProtectionStore(ports: Ports): RemoteProtectionStore | undefined {
  const { projects, workspaces } = ports;
  if (
    !projects.readRemoteProtection ||
    !projects.compareAndSetRemoteProtection ||
    !projects.subscribeToMutations ||
    !workspaces.subscribeToMutations
  )
    return undefined;
  const source = createGitPolicySource(
    ports,
    () => {
      if (!ports.active() || !ports.owner()) denied();
    },
    unavailable,
    denied,
  )!;
  return {
    capture: source.capture,
    dispose: source.dispose,
    async read(workspaceId, key) {
      const current = await source.read(workspaceId, (projectId, rootPath) =>
        projects.readRemoteProtection!(projectId, rootPath, key),
      );
      return { ...current, decision: current.value };
    },
    async set(workspaceId, projectId, key, expectedRevision, status, authorize, sourceToken) {
      return source.set(workspaceId, projectId, sourceToken, authorize, (rootPath, confirm) =>
        projects.compareAndSetRemoteProtection!({
          projectId,
          rootPath,
          key,
          expectedRevision,
          status,
          authorize: confirm,
        }),
      );
    },
  };
}

/** The same lifecycle/CAS adapter, with a strictly separate tag persistence namespace. */
export function createRemoteTagProtectionStore(
  ports: Omit<Ports, "projects"> & {
    projects: Pick<ProjectRegistry, "get" | "subscribeToMutations"> &
      Pick<
        ProjectPolicyCapabilities,
        "readRemoteTagProtection" | "compareAndSetRemoteTagProtection"
      >;
  },
): RemoteProtectionStore | undefined {
  const { projects } = ports;
  return createRemoteProtectionStore({
    ...ports,
    projects: {
      get: projects.get.bind(projects),
      subscribeToMutations: projects.subscribeToMutations?.bind(projects),
      readRemoteProtection: projects.readRemoteTagProtection?.bind(projects),
      compareAndSetRemoteProtection: projects.compareAndSetRemoteTagProtection?.bind(projects),
    },
  });
}
