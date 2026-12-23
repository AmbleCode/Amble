import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

import type { StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import { RemoteContextError, type RemoteContextIdentity } from "./context-store.js";

export interface RemoteContextAuthority {
  /** Native tools retain OpenCode's Owner authority. */
  authorizeNativeOwner?(identity: RemoteContextIdentity): Promise<void>;
  /** Recheck the execution host's current project and record before private context is read. */
  authorize(
    identity: RemoteContextIdentity,
    resume: boolean,
    purpose?: "interactive" | "history",
  ): Promise<void>;
}

export function createRemoteContextAuthority(deps: {
  getAgent(id: string): Promise<StoredAgentRecord | null>;
  getWorkspace(id: string): Promise<{
    cwd: string;
    projectId: string | null;
    archivedAt?: string | null;
  } | null>;
  getProject(id: string): Promise<{ archivedAt?: string | null } | null>;
  requirePrincipal?(id: string): { permissions: readonly string[] };
}): RemoteContextAuthority {
  return {
    async authorizeNativeOwner(identity) {
      if (!identity.owner) return; // Local host Owner.
      if (identity.owner.kind !== "device" || !deps.requirePrincipal)
        throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
      try {
        if (
          !deps.requirePrincipal(identity.owner.principalId).permissions.includes("daemon.manage")
        )
          throw new Error();
      } catch {
        throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
      }
    },
    async authorize(identity, resume, purpose = "interactive") {
      const denied = () => new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
      if (resume) {
        const record = await deps.getAgent(identity.agentId);
        if (
          !record ||
          record.provider !== identity.provider ||
          record.workspaceId !== identity.workspaceId ||
          resolve(record.cwd) !== resolve(identity.cwd) ||
          JSON.stringify(record.owner ?? null) !== JSON.stringify(identity.owner)
        )
          throw denied();
      }
      // Archived history can remain readable after its workspace was archived or removed.
      // It has no model route or execution tools.
      if (purpose === "history") return;
      const workspace = await deps.getWorkspace(identity.workspaceId);
      if (!workspace || workspace.archivedAt) throw denied();
      // A projectless workspace has no project that could be archived.
      if (workspace.projectId) {
        const project = await deps.getProject(workspace.projectId);
        if (!project || project.archivedAt) throw denied();
      }
      try {
        const root = await realpath(workspace.cwd);
        const cwd = await realpath(identity.cwd);
        const within = relative(root, cwd);
        if (within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) throw denied();
      } catch {
        throw denied();
      }
    },
  };
}
