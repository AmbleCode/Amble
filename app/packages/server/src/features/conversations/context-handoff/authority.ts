import { realpath } from "node:fs/promises";
import { relative, isAbsolute, sep } from "node:path";
import type { ManagedAgent } from "../../../server/agent/agent-manager.js";
import type { AgentRunOptions } from "../../../server/agent/agent-sdk-types.js";
import type { WorkspaceRegistry, ProjectRegistry } from "../../../server/workspace-registry.js";
import { assertWorkspaceAutomationAllowed } from "../../../server/workspace-automation-gate.js";

interface Dependencies {
  workspaces: Pick<WorkspaceRegistry, "get">;
  projects: Pick<ProjectRegistry, "get">;
  requirePrincipal(id: string): {
    permissions: readonly string[];
  };
  isRemoteModelProvider(provider: string): boolean;
}
interface Identity {
  workspaceId: string | undefined;
  cwd: string;
  provider: string;
  owner: string;
  session: ManagedAgent["session"] | undefined;
}
interface Approval {
  identity: Identity;
  projectId: string | null;
}

/** The creator's current grant and an approval bound to this agent, runtime and location. */
export class ContextHandoffAuthority {
  private readonly approvals = new Map<string, Approval>();
  private readonly checking = new Map<string, symbol>();
  private revision = 0;
  constructor(private readonly dependencies: Dependencies) {}

  invalidateWorkspace(workspaceId: string): void {
    this.revision++;
    for (const [agentId, approval] of this.approvals)
      if (approval.identity.workspaceId === workspaceId) this.approvals.delete(agentId);
  }
  invalidateProject(projectId: string): void {
    this.revision++;
    for (const [agentId, approval] of this.approvals)
      if (approval.projectId === projectId) this.approvals.delete(agentId);
  }

  private identity(agent: ManagedAgent): Identity {
    return {
      workspaceId: agent.workspaceId,
      cwd: agent.cwd,
      provider: agent.provider,
      owner: JSON.stringify(agent.owner ?? null),
      session: agent.session,
    };
  }
  private matches(agent: ManagedAgent, identity: Identity): boolean {
    const current = this.identity(agent);
    return (
      current.workspaceId === identity.workspaceId &&
      current.cwd === identity.cwd &&
      current.provider === identity.provider &&
      current.owner === identity.owner &&
      current.session === identity.session
    );
  }
  private assertPrincipal(agent: ManagedAgent, _projectId: string | null): void {
    if (agent.owner?.kind === "daemon" || !agent.workspaceId)
      throw new Error("CONTEXT_HANDOFF_DENIED");
    if (!agent.owner) return; // Existing host Owner chats remain local, without a cloud/device dependency.
    try {
      const current = this.dependencies.requirePrincipal(agent.owner.principalId);
      if (!current.permissions.includes("workspace.write"))
        throw new Error("CONTEXT_HANDOFF_DENIED");
    } catch {
      throw new Error("CONTEXT_HANDOFF_DENIED");
    }
  }

  assert = (agent: ManagedAgent): void => {
    const approval = this.approvals.get(agent.id);
    if (!approval || !this.matches(agent, approval.identity))
      throw new Error("CONTEXT_HANDOFF_DENIED");
    this.assertPrincipal(agent, approval.projectId);
  };

  authorize = async (agent: ManagedAgent): Promise<void> => {
    const revision = this.revision;
    const identity = this.identity(agent);
    const checking = Symbol();
    // A newer check supersedes this agent's previous approval. Other agents cannot borrow it.
    this.approvals.delete(agent.id);
    this.checking.set(agent.id, checking);
    try {
      if (!identity.workspaceId || agent.owner?.kind === "daemon")
        throw new Error("CONTEXT_HANDOFF_DENIED");
      const workspace = await this.dependencies.workspaces.get(identity.workspaceId);
      if (!workspace || workspace.archivedAt) throw new Error("CONTEXT_HANDOFF_DENIED");
      try {
        assertWorkspaceAutomationAllowed(workspace.untrustedSource);
      } catch {
        throw new Error("CONTEXT_HANDOFF_DENIED");
      }
      if (workspace.projectId) {
        const project = await this.dependencies.projects.get(workspace.projectId);
        if (!project || project.archivedAt) throw new Error("CONTEXT_HANDOFF_DENIED");
      }
      this.assertPrincipal(agent, workspace.projectId);
      try {
        const within = relative(await realpath(workspace.cwd), await realpath(identity.cwd));
        if (within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within))
          throw new Error("CONTEXT_HANDOFF_DENIED");
      } catch {
        throw new Error("CONTEXT_HANDOFF_DENIED");
      }
      if (
        this.revision !== revision ||
        this.checking.get(agent.id) !== checking ||
        !this.matches(agent, identity)
      )
        throw new Error("CONTEXT_HANDOFF_DENIED");
      this.assertPrincipal(agent, workspace.projectId); // Revocation may occur while filesystem checks yield.
      // Publish only after containment, mutation, identity and live-principal checks all succeed.
      this.approvals.set(agent.id, { identity, projectId: workspace.projectId });
    } finally {
      // An older failed check must not erase a newer successful approval.
      if (this.checking.get(agent.id) === checking) this.checking.delete(agent.id);
    }
  };

  runOptions = (
    agent: ManagedAgent,
  ): Pick<AgentRunOptions, "remoteExecutionActor" | "assertRemoteExecutionAuthority"> => {
    if (!this.dependencies.isRemoteModelProvider(agent.provider)) return {};
    return {
      assertRemoteExecutionAuthority: () => this.authorize(agent),
      remoteExecutionActor: { kind: "owner" },
    };
  };
}
