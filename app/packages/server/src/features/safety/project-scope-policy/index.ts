import path from "node:path";
import { realpath } from "node:fs/promises";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";

export interface ProjectScopeAuthority {
  principalId: string;
  projectIds: readonly string[];
}
export interface ProjectScopePolicyDependencies {
  projects: Pick<ProjectRegistry, "get">;
  workspaces: Pick<WorkspaceRegistry, "get" | "listAll">;
  agent(id: string): Promise<{
    owner?: AgentOwner;
    provider?: string;
    persistence?: { nativeHandle?: string } | null;
    workspaceId?: string | null;
  } | null>;
  isRemoteModelAgent?(agent: {
    provider?: string;
    persistence?: { nativeHandle?: string } | null;
  }): boolean;
}

/** Per-principal project scope for bot connections. Provider tools continue to execute as the host account. */
export class ProjectScopePolicy {
  private revoked = false;
  private readonly revocation = new AbortController();

  get signal(): AbortSignal {
    return this.revocation.signal;
  }
  constructor(
    readonly authority: ProjectScopeAuthority,
    private readonly dependencies: ProjectScopePolicyDependencies,
  ) {}

  revoke(): void {
    this.revoked = true;
    this.revocation.abort();
  }
  get active(): boolean {
    return !this.revoked;
  }

  async filter<T>(values: T[], allows: (value: T) => Promise<boolean>): Promise<T[]> {
    const result: T[] = [];
    for (const value of values) if (await allows(value)) result.push(value);
    return this.revoked ? [] : result;
  }

  async allowsProject(projectId: string): Promise<boolean> {
    if (this.revoked || !this.authority.projectIds.includes(projectId)) return false;
    const project = await this.dependencies.projects.get(projectId);
    return !this.revoked && !!project && !project.archivedAt;
  }

  async allowsWorkspace(workspaceId: string): Promise<boolean> {
    if (this.revoked) return false;
    const workspace = await this.dependencies.workspaces.get(workspaceId);
    // A projectless workspace is outside every project scope.
    if (!workspace?.projectId || workspace.archivedAt) return false;
    return this.allowsProject(workspace.projectId);
  }

  async allowsAgent(agentId: string): Promise<boolean> {
    if (this.revoked) return false;
    const agent = await this.dependencies.agent(agentId);
    // Remote conversation context is private to the principal that opened it.
    // Owner sessions do not use this scope policy and retain host authority.
    if (
      agent &&
      this.dependencies.isRemoteModelAgent?.(agent) === true &&
      (agent.owner?.kind !== "device" || agent.owner.principalId !== this.authority.principalId)
    )
      return false;
    return !!agent?.workspaceId && (await this.allowsWorkspace(agent.workspaceId));
  }

  async workspaceForRoot(cwd: string): Promise<string | null> {
    if (this.revoked || !path.isAbsolute(cwd)) return null;
    const requested = path.resolve(cwd);
    for (const workspace of await this.dependencies.workspaces.listAll()) {
      if (
        path.relative(path.resolve(workspace.cwd), requested) !== "" ||
        !(await this.allowsWorkspace(workspace.workspaceId))
      )
        continue;
      // A client cannot select another directory by substituting a linked cwd.
      try {
        if (
          path.relative(await realpath(workspace.cwd), await realpath(cwd)) === "" &&
          !this.revoked
        )
          return workspace.workspaceId;
      } catch {
        return null;
      }
    }
    return null;
  }
}
