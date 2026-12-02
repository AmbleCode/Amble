import type {
  WorkflowKind,
  WorkflowTarget,
  WorkflowDownloadRequest,
  WorkflowDownloadOutcome,
} from "@getpaseo/protocol/browser-automation/workflows";

export interface AgentWorkflowRegistration {
  serverId: string;
  workspaceId: string;
  agentId?: string;
  kind: Exclude<WorkflowKind, "file-download">;
  title: string;
  current(): {
    active: boolean;
    status: WorkflowTarget["status"];
    reason?: WorkflowTarget["reason"];
  };
  open(): void | boolean | Promise<void | boolean>;
}
export interface AgentFileDownloadRegistration extends Omit<
  AgentWorkflowRegistration,
  "kind" | "open"
> {
  requestDownload(input: WorkflowDownloadRequest): Promise<WorkflowDownloadOutcome>;
}
export interface WorkflowScope {
  serverId: string;
  workspaceId: string;
  agentId?: string;
}

/** A narrow presentation registry, like view-focus; feature owners retain all effects. */
export function createWorkflowNavigationRegistry(instanceId: string) {
  type Target =
    | AgentWorkflowRegistration
    | (AgentFileDownloadRegistration & { kind: "file-download" });
  const targets = new Map<string, Target>();
  let sequence = 0;
  const eligible = (target: Target, scope: WorkflowScope) =>
    target.serverId === scope.serverId &&
    target.workspaceId === scope.workspaceId &&
    (!target.agentId || target.agentId === scope.agentId) &&
    target.current().active;
  const register = (target: Target) => {
    const id = `workflow:${instanceId}:${++sequence}`;
    targets.set(id, target);
    return () => {
      if (targets.get(id) === target) targets.delete(id);
    };
  };
  return {
    register,
    registerDownload: (target: AgentFileDownloadRegistration) =>
      register({ ...target, kind: "file-download" }),
    list(scope: WorkflowScope): WorkflowTarget[] {
      const listed = [...targets].flatMap(([targetId, target]) =>
        eligible(target, scope)
          ? [
              {
                targetId,
                kind: target.kind,
                title: target.title.slice(0, 1000),
                status: target.current().status,
                ...(target.current().reason ? { reason: target.current().reason } : {}),
              },
            ]
          : [],
      );
      if (listed.length > 1000) throw new Error("workflow_target_limit");
      return listed;
    },
    async open(
      scope: WorkflowScope,
      targetId: string,
      current: () => boolean,
    ): Promise<WorkflowKind | null> {
      const target = targets.get(targetId);
      if (
        !target ||
        target.kind === "file-download" ||
        !current() ||
        !eligible(target, scope) ||
        target.current().status !== "available"
      )
        return null;
      const result = target.open();
      // Synchronous navigation can intentionally unmount the owner. Never defer its effect.
      if (!(result instanceof Promise)) return result === false || !current() ? null : target.kind;
      const opened = await result;
      return opened !== false &&
        current() &&
        targets.get(targetId) === target &&
        eligible(target, scope) &&
        target.current().status === "available"
        ? target.kind
        : null;
    },
    async requestDownload(
      scope: WorkflowScope,
      targetId: string,
      input: WorkflowDownloadRequest,
      current: () => boolean,
    ): Promise<WorkflowDownloadOutcome | null> {
      const target = targets.get(targetId);
      if (
        !target ||
        target.kind !== "file-download" ||
        !current() ||
        !eligible(target, scope) ||
        target.current().status !== "available"
      )
        return null;
      const result = await target.requestDownload(input);
      if (
        !current() ||
        targets.get(targetId) !== target ||
        !eligible(target, scope) ||
        target.current().status !== "available"
      )
        return { requestId: input.requestId, status: "unknown", code: "workflow_download_stale" };
      return result;
    },
  };
}
export type WorkflowNavigationRegistry = ReturnType<typeof createWorkflowNavigationRegistry>;
