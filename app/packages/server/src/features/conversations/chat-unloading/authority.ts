import type { AgentOwner } from "../../../server/agent/agent-owner.js";

interface AgentIdentity {
  workspaceId?: string;
  owner?: AgentOwner;
  provider: string;
  internal?: boolean;
  session?: unknown;
}

export interface UnloadAuthorityDependencies {
  getAgent(id: string): AgentIdentity | null;
  getStoredAgent(id: string): Promise<AgentIdentity | null>;
  getWorkspace(
    id: string,
  ): Promise<{ projectId: string | null; archivedAt?: string | null } | null>;
  getProject(id: string): Promise<{ archivedAt?: string | null } | null>;
  requirePrincipal(id: string): {
    permissions: readonly string[];
    developer?: { projectIds: readonly string[] };
  };
  isRemoteProvider(provider: string): boolean;
  placementRevision(): number;
}

export interface UnloadAgentAdmission {
  (): void;
  assertPlacementCurrent?(): Promise<void>;
}

function denied(): never {
  throw new Error("CHAT_UNLOAD_ACCESS_DENIED");
}

/** Caller identity is retained by the host catalog, never accepted as a tool argument. */
export function createUnloadAgentAuthorizer(deps: UnloadAuthorityDependencies) {
  return async (callerId: string | undefined, targetId: string): Promise<UnloadAgentAdmission> => {
    // An unbound native schema must never acquire local Owner authority.
    if (!callerId) denied();
    const revision = deps.placementRevision();
    const caller = deps.getAgent(callerId);
    if (
      !caller ||
      caller.internal ||
      caller.owner?.kind === "daemon" ||
      deps.isRemoteProvider(caller.provider)
    )
      denied();
    const principalForCaller = () => {
      if (caller.owner?.kind !== "device") return undefined;
      try {
        const principal = deps.requirePrincipal(caller.owner.principalId);
        if (
          !principal.permissions.includes("workspace.write") ||
          (!principal.permissions.includes("daemon.manage") && !principal.developer)
        )
          denied();
        return principal;
      } catch {
        denied();
      }
    };
    principalForCaller();
    const session = caller.session;
    const identity = JSON.stringify([
      caller.workspaceId,
      caller.owner,
      caller.provider,
      caller.internal,
    ]);
    const target = deps.getAgent(targetId) ?? (await deps.getStoredAgent(targetId));
    if (!target?.workspaceId) denied();
    const workspaceId = target.workspaceId;
    const targetIdentity = JSON.stringify([target.workspaceId, target.owner, target.provider]);
    const workspace = await deps.getWorkspace(workspaceId);
    if (!workspace || workspace.archivedAt) denied();
    const workspaceIdentity = JSON.stringify(workspace);
    const projectId = workspace.projectId;
    // A projectless workspace has no project that could be archived.
    const project = projectId ? await deps.getProject(projectId) : null;
    if (projectId && (!project || project.archivedAt)) denied();
    const projectIdentity = JSON.stringify(project);
    const assertCurrent: UnloadAgentAdmission = () => {
      if (deps.placementRevision() !== revision) denied();
      const current = deps.getAgent(callerId);
      if (
        !current ||
        current.session !== session ||
        JSON.stringify([current.workspaceId, current.owner, current.provider, current.internal]) !==
          identity
      )
        denied();
      const liveTarget = deps.getAgent(targetId);
      if (
        liveTarget &&
        JSON.stringify([liveTarget.workspaceId, liveTarget.owner, liveTarget.provider]) !==
          targetIdentity
      )
        denied();
      const principal = principalForCaller();
      if (
        principal?.developer &&
        (!projectId || !principal.developer.projectIds.includes(projectId))
      )
        denied();
    };
    assertCurrent.assertPlacementCurrent = async () => {
      assertCurrent();
      if (JSON.stringify(await deps.getWorkspace(workspaceId)) !== workspaceIdentity) denied();
      if (projectId && JSON.stringify(await deps.getProject(projectId)) !== projectIdentity)
        denied();
      assertCurrent();
    };
    assertCurrent();
    return assertCurrent;
  };
}
