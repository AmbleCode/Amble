import type { Logger } from "pino";
import type { CoordinatorHost } from "../../agent-session/bots/coordinator/index.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import {
  isLocalOwnerPrincipalId,
  localOwnerPrincipal,
} from "../../../server/authorization/local-owner.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { createAgentMessageAuthority, isOwnerPrincipal } from "./authority.js";

/** Whether a stored agent owner is still an Owner of this computer. Daemon owners never are. */
export function createAgentOwnerCheck(access: Pick<RemoteAccess, "requirePrincipal">) {
  return (owner: AgentOwner): boolean => {
    if (owner.kind !== "device") return false;
    try {
      return isOwnerPrincipal(
        localOwnerPrincipal(owner.principalId) ?? access.requirePrincipal(owner.principalId),
      );
    } catch {
      return false;
    }
  };
}

/** Connects the daemon's own pairing, placement and agent owners to the agent-message check. */
export function connectHostAgentMessageAuthority(host: {
  agentManager: AgentManager;
  agentStorage: Pick<AgentStorage, "get">;
  workspaces: Pick<WorkspaceRegistry, "get">;
  projects: Pick<ProjectRegistry, "get">;
  access: Pick<RemoteAccess, "requirePrincipal">;
  /** A project Coordinator reads only its own project's agents. */
  coordinator?: Pick<CoordinatorHost, "mayRead">;
  logger: Pick<Logger, "warn">;
}): void {
  const { agentManager, access } = host;
  const read = async (agentId: string) =>
    agentManager.getAgent(agentId) ??
    agentManager.getRetiredInternalAgent(agentId)?.record ??
    (await host.agentStorage.get(agentId));
  // The local owner is not a registered pairing, so the pairing store cannot revalidate it.
  const requirePrincipal = (principalId: string) =>
    localOwnerPrincipal(principalId) ?? access.requirePrincipal(principalId);
  agentManager.setAgentMessageAuthority(
    createAgentMessageAuthority({
      read,
      workspaceActive: async (workspaceId) => {
        const workspace = await host.workspaces.get(workspaceId);
        if (!workspace || workspace.archivedAt) return false;
        // A projectless workspace has no project that could be archived.
        if (workspace.projectId === null) return true;
        const project = await host.projects.get(workspace.projectId);
        return !!project && !project.archivedAt;
      },
      requirePrincipal,
      mayRead: host.coordinator?.mayRead,
      // Re-pairing a device revokes its old grant and strands every agent created under it.
      // The authority has already shown that a live Owner is acting and that this agent's
      // stored owner is dead; re-check both here so the record only ever moves to a live
      // Owner, never off the local owner or off a credential that is still valid.
      adoptOwner: async (agentId, principalId) => {
        const current = await read(agentId);
        const stored = current?.owner?.kind === "device" ? current.owner.principalId : undefined;
        if (!stored || stored === principalId || isLocalOwnerPrincipalId(stored)) return false;
        try {
          access.requirePrincipal(stored);
          return false;
        } catch (error) {
          if (!(error instanceof Error) || error.message !== "OWNER_CREDENTIAL_DENIED") throw error;
        }
        return agentManager.adoptAgentOwner(agentId, principalId);
      },
      audit: (entry) =>
        host.logger.warn(
          entry,
          entry.code === "OWNER_AUTHORITY_ADOPTED"
            ? "Agent owner credential was revoked; a live Owner now owns the agent"
            : "Owner connection authority applied to an agent owned by another credential",
        ),
    }),
  );
}
