import type { WorkflowKind } from "@getpaseo/protocol/browser-automation/workflows";
import { resolve } from "node:path";
export type AgentWorkflowOperation = "discover" | "extension" | WorkflowKind;
/** Original host-owned actor binding; receiving-client authority is separate. */
export interface AgentWorkflowAccess {
  agentId: string;
  /** The principal that started the agent; feature grants are read from it. Absent on older ports. */
  principalId?: string;
  workspaceId: string;
  projectId: string;
  cwd: string;
  scopeId: string;
  /** Synchronous original-actor fence for retained read results. Absent on older ports. */
  current?(operation?: AgentWorkflowOperation): boolean;
  authorize(operation: AgentWorkflowOperation): Promise<boolean>;
}

interface Binding {
  agentId: string;
  workspaceId: string;
  cwd: string;
  originId?: string;
  originKey: string;
  internal?: boolean;
  daemonOwned?: boolean;
}
interface Principal {
  permissions: readonly string[];
  developer?: { projectIds: readonly string[] };
}
export interface AgentWorkflowAuthorityOptions {
  agentId: string;
  sessionId: string;
  principalId?: string;
  developer: boolean;
  current(): boolean;
  readAgent(): Binding | null;
  principal(id: string): Principal | undefined;
  workspace(
    id: string,
  ): Promise<{ projectId: string; cwd: string; archivedAt?: string | null } | null>;
  project(id: string): Promise<{ archivedAt?: string | null } | null>;
  /** Registry-owned synchronous fence for retained results after async admission. */
  capturePlacement?(workspaceId: string, projectId: string): Promise<() => void>;
  resourcesAllowed(agentId: string): Promise<boolean>;
  publishAllowed(cwd: string): Promise<boolean>;
  publishCurrent(): boolean;
  shareAllowed(): boolean;
  desktopAllowed(): boolean;
  /** Existing session-level owner plugin authority; absent ports deny extensions. */
  extensionAllowed?(): boolean;
}

/** No inferred Owner. Each returned guard retains the exact original actor and placement. */
function isOriginalActor(
  options: AgentWorkflowAuthorityOptions,
  initial: Binding | null,
): initial is Binding & { originId: string } {
  return Boolean(
    initial &&
    initial.agentId === options.agentId &&
    !initial.internal &&
    !initial.daemonOwned &&
    initial.workspaceId &&
    initial.originId &&
    initial.originId === options.principalId,
  );
}

export async function createAgentWorkflowAccess(
  options: AgentWorkflowAuthorityOptions,
): Promise<AgentWorkflowAccess | null> {
  const initial = options.readAgent();
  if (!isOriginalActor(options, initial)) return null;
  try {
    const principal = options.principal(initial.originId);
    if (
      !options.current() ||
      !principal ||
      !principal.permissions.includes("workspace.read") ||
      !principal.permissions.includes("workspace.write") ||
      Boolean(principal.developer) !== options.developer
    )
      return null;
  } catch {
    return null;
  }
  const workspace = await options.workspace(initial.workspaceId);
  if (!workspace || workspace.archivedAt || resolve(workspace.cwd) !== resolve(initial.cwd))
    return null;
  const projectId = workspace.projectId;
  let assertPlacement: (() => void) | undefined;
  try {
    assertPlacement = await options.capturePlacement?.(initial.workspaceId, projectId);
  } catch {
    return null;
  }
  const bound = () => {
    try {
      assertPlacement?.();
    } catch {
      return false;
    }
    const current = options.readAgent();
    if (
      !options.current() ||
      !current ||
      current.internal ||
      current.daemonOwned ||
      current.agentId !== initial.agentId ||
      current.workspaceId !== initial.workspaceId ||
      resolve(current.cwd) !== resolve(initial.cwd) ||
      current.originId !== initial.originId ||
      current.originKey !== initial.originKey
    )
      return false;
    const principal = options.principal(initial.originId!);
    return (
      !!principal &&
      principal.permissions.includes("workspace.read") &&
      principal.permissions.includes("workspace.write") &&
      Boolean(principal.developer) === options.developer &&
      (!principal.developer || principal.developer.projectIds.includes(projectId))
    );
  };
  const placement = async () => {
    const current = await options.workspace(initial.workspaceId);
    const project = await options.project(projectId);
    return (
      !!current &&
      !current.archivedAt &&
      current.projectId === projectId &&
      resolve(current.cwd) === resolve(initial.cwd) &&
      !!project &&
      !project.archivedAt
    );
  };
  const currentFor = (operation?: AgentWorkflowOperation) => {
    if (!bound()) return false;
    if (operation !== "extension") return true;
    const principal = options.principal(initial.originId!);
    return (
      options.extensionAllowed?.() === true &&
      !options.developer &&
      !principal?.developer &&
      principal?.permissions.includes("daemon.manage") === true
    );
  };
  const authorize = async (operation: AgentWorkflowOperation) => {
    try {
      // The receiving client's save pipeline cannot carry this source guard yet.
      if (
        operation === "file-download" ||
        !currentFor(operation) ||
        !(await placement()) ||
        !(await options.resourcesAllowed(initial.agentId))
      )
        return false;
      if (operation === "publish" && !(await options.publishAllowed(initial.cwd))) return false;
      if (operation === "share-app" && !options.shareAllowed()) return false;
      if (operation === "remote-desktop" && !options.desktopAllowed()) return false;
      return (
        (await placement()) &&
        currentFor(operation) &&
        (operation !== "remote-desktop" || options.desktopAllowed()) &&
        (operation !== "share-app" || options.shareAllowed()) &&
        (operation !== "publish" || options.publishCurrent())
      );
    } catch {
      return false;
    }
  };
  const access = {
    agentId: initial.agentId,
    principalId: initial.originId,
    workspaceId: initial.workspaceId,
    projectId,
    cwd: initial.cwd,
    scopeId: JSON.stringify([
      options.sessionId,
      initial.originId,
      initial.workspaceId,
      projectId,
      initial.cwd,
      initial.originKey,
    ]),
    ...(assertPlacement ? { current: currentFor } : {}),
    authorize,
  };
  return (await authorize("discover")) ? access : null;
}
