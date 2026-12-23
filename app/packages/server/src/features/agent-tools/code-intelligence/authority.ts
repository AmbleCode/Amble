import { realpath } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import type { CodeIntelligenceAccess } from "./contracts.js";
import type { SourceReadPolicy } from "../../../server/file-explorer/workspace-search.js";
import { isOwnerPrincipal } from "../../pairing/owner-connection-authority/index.js";

interface AgentIdentity {
  cwd: string;
  provider: string;
  workspaceId?: string | null;
  session?: unknown;
  internal?: boolean;
  owner?:
    | { kind: "device"; principalId: string }
    | { kind: "daemon"; daemonId: string; executionId: string };
}
interface WorkspaceIdentity {
  cwd: string;
  projectId: string | null;
  archivedAt?: string | null;
  untrustedSource?: unknown;
}
interface ProjectIdentity {
  rootPath: string;
  archivedAt?: string | null;
}

export interface CodeIntelligenceAuthorityDependencies {
  getAgent(id: string): AgentIdentity | null | undefined;
  getWorkspace(id: string): Promise<WorkspaceIdentity | null>;
  getProject(id: string): Promise<ProjectIdentity | null>;
  isRemoteModelProvider(provider: string): boolean;
  requirePrincipal(id: string): {
    permissions: readonly string[];
    developer?: { projectIds: readonly string[] };
  };
  sourceReadPolicy?(
    principalId: string,
    projectId: string,
  ): Pick<SourceReadPolicy, "authorizeRead">;
}

function usableActor(
  agent: AgentIdentity | null | undefined,
  deps: CodeIntelligenceAuthorityDependencies,
): agent is AgentIdentity & { workspaceId: string } {
  return (
    !!agent?.workspaceId &&
    !agent.internal &&
    agent.owner?.kind !== "daemon" &&
    !deps.isRemoteModelProvider(agent.provider)
  );
}

function identityOf(agent: AgentIdentity | null | undefined) {
  return agent
    ? JSON.stringify({
        cwd: agent.cwd,
        provider: agent.provider,
        workspaceId: agent.workspaceId,
        owner: agent.owner,
        internal: agent.internal,
      })
    : null;
}

// The fields the registry treats as placement. Names, branches and refresh times change while a
// run starts and say nothing about who may read the folder.
function workspacePlacement(workspace: WorkspaceIdentity | null) {
  return (
    workspace &&
    JSON.stringify([
      workspace.projectId,
      workspace.cwd,
      workspace.archivedAt,
      workspace.untrustedSource,
    ])
  );
}

function projectPlacement(project: ProjectIdentity | null) {
  return project && JSON.stringify([project.rootPath, project.archivedAt]);
}

function principalAllows(
  agent: AgentIdentity,
  projectId: string | null,
  deps: CodeIntelligenceAuthorityDependencies,
): boolean {
  if (!agent.owner) return true; // Existing local Owner admission.
  if (agent.owner.kind !== "device") return false;
  const principal = deps.requirePrincipal(agent.owner.principalId);
  return (
    principal.permissions.includes("workspace.read") &&
    principal.permissions.includes("workspace.write") &&
    principal.permissions.includes("hub.execute") &&
    (!principal.developer ||
      (projectId !== null && principal.developer.projectIds.includes(projectId)))
  );
}

function heldByOwner(agent: AgentIdentity, deps: CodeIntelligenceAuthorityDependencies): boolean {
  if (agent.owner?.kind !== "device") return false;
  try {
    return isOwnerPrincipal(deps.requirePrincipal(agent.owner.principalId));
  } catch {
    return false;
  }
}

/** Retained MCP caller identity, never a tool argument. No remote inference tools. */
export function createCodeIntelligenceAccessResolver(deps: CodeIntelligenceAuthorityDependencies) {
  return async (callerAgentId: string | undefined): Promise<CodeIntelligenceAccess | null> => {
    if (!callerAgentId) return null;
    const initial = deps.getAgent(callerAgentId);
    if (!usableActor(initial, deps)) return null;
    const session = initial.session;
    const identity = identityOf(initial);
    const workspaceId = initial.workspaceId;
    const cwd = initial.cwd;
    const initialWorkspace = await deps.getWorkspace(workspaceId);
    if (!initialWorkspace || initialWorkspace.archivedAt) return null;
    const projectId = initialWorkspace.projectId;
    // A projectless workspace has no project that could be archived.
    const readProject = async () => (projectId ? deps.getProject(projectId) : null);
    const initialProject = await readProject();
    if (projectId && (!initialProject || initialProject.archivedAt)) return null;
    const workspaceIdentity = workspacePlacement(initialWorkspace);
    const projectIdentity = projectPlacement(initialProject);
    let root: string;
    let workspaceRoot: string;
    try {
      root = await realpath(cwd);
      workspaceRoot = await realpath(initialWorkspace.cwd);
    } catch {
      return null;
    }
    const within = relative(workspaceRoot, root);
    if (within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) return null;
    const sourcePolicy =
      initial.owner?.kind === "device" && projectId
        ? deps.sourceReadPolicy?.(initial.owner.principalId, projectId)
        : null;
    const authorize = async (): Promise<boolean> => {
      try {
        if (
          identityOf(deps.getAgent(callerAgentId)) !== identity ||
          deps.getAgent(callerAgentId)?.session !== session
        )
          return false;
        const workspace = await deps.getWorkspace(workspaceId);
        const project = await readProject();
        if (
          workspacePlacement(workspace) !== workspaceIdentity ||
          projectPlacement(project) !== projectIdentity
        )
          return false;
        if (
          (await realpath(cwd)) !== root ||
          (await realpath(initialWorkspace.cwd)) !== workspaceRoot
        )
          return false;
        // Metadata and actor are re-resolved after filesystem awaits; principal is
        // checked last so a mid-read revocation cannot authorize outgoing data.
        if (
          workspacePlacement(await deps.getWorkspace(workspaceId)) !== workspaceIdentity ||
          projectPlacement(await readProject()) !== projectIdentity ||
          identityOf(deps.getAgent(callerAgentId)) !== identity ||
          deps.getAgent(callerAgentId)?.session !== session
        )
          return false;
        const current = deps.getAgent(callerAgentId);
        return (
          usableActor(current, deps) &&
          principalAllows(current, projectId, deps) &&
          // Without a source policy, only an Owner may read.
          (!!sourcePolicy || !current.owner || heldByOwner(current, deps))
        );
      } catch {
        return false;
      }
    };
    if (initial.owner && !sourcePolicy && !heldByOwner(initial, deps)) return null;
    const authorizePath = async (relativePath: string) => {
      if (!(await authorize())) return false;
      if (sourcePolicy) {
        const workspaceRelative = relative(workspaceRoot, root).split(sep).join("/");
        if (
          !(await sourcePolicy.authorizeRead({
            root: initialWorkspace.cwd,
            relativePath: workspaceRelative ? `${workspaceRelative}/${relativePath}` : relativePath,
          }))
        )
          return false;
      }
      return authorize();
    };
    const access = { root, projectId, authorize, authorizePath };
    return (await authorize()) ? access : null;
  };
}
