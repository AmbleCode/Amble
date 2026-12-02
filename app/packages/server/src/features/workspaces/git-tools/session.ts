import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { createRunGitCommand } from "../../../utils/run-git-command.js";
import { GitToolsService, GitToolsError, type GitToolsPorts } from "./service.js";
import { GitMaintenanceError, RepositoryMaintenance } from "./maintenance.js";
export type GitToolsOutboundMessage = Extract<
  SessionOutboundMessage,
  { type: "git.tools.read.response" | "git.tools.execute.response" | "rpc_error" }
>;

export function createGitToolsSessionHandler(
  ports: GitToolsPorts & { emit(message: GitToolsOutboundMessage): void },
) {
  const service = new GitToolsService(ports);
  // Maintenance must stay reachable when the ordinary metadata scan refuses a repository.
  const maintenance = new RepositoryMaintenance({
    authorize: (id, write) => ports.authorize(id, write),
    resolveWorkspace: (id) => ports.resolveWorkspace(id),
    runGit: ports.runGit ?? createRunGitCommand("git-maintenance"),
    signal: ports.signal,
  });
  const executions = new WeakMap<object, { workspaceId: string; confirm(): void }>();
  const confirmRemoteTagResult = (message: SessionOutboundMessage) => {
    if (
      message.type === "git.tools.read.response" &&
      "purpose" in message.payload.result &&
      (message.payload.result.purpose === "remote-tag-protection" ||
        message.payload.result.purpose === "remote-tag-deletion")
    )
      service.confirmRemoteTagDelivery(message.payload.workspaceId, message.payload.result, false);
    if (
      message.type === "git.tools.execute.response" &&
      (message.payload.remoteTagProtection || message.payload.remoteTagDeletion)
    )
      service.confirmRemoteTagDelivery(message.payload.workspaceId, message.payload.snapshot, true);
  };
  const confirmDelivery = (message: SessionOutboundMessage): SessionOutboundMessage => {
    if (message.type !== "git.tools.read.response" && message.type !== "git.tools.execute.response")
      return message;
    try {
      confirmRemoteTagResult(message);
      if (message.type === "git.tools.read.response" && "modulesToken" in message.payload.result)
        service.confirmSubmoduleDelivery(
          message.payload.workspaceId,
          message.payload.result,
          false,
        );
      if (message.type === "git.tools.read.response" && "attributeScope" in message.payload.result)
        service.confirmLfsDelivery(message.payload.workspaceId, message.payload.result);
      if (message.type === "git.tools.execute.response" && message.payload.submodules)
        service.confirmSubmoduleDelivery(
          message.payload.workspaceId,
          message.payload.submodules,
          true,
        );
      if (message.type === "git.tools.read.response" && "worktreesToken" in message.payload.result)
        service.confirmWorktreeDelivery(message.payload.workspaceId, message.payload.result);
      if (message.type === "git.tools.execute.response") {
        const proof = executions.get(message.payload.snapshot);
        if (!proof || proof.workspaceId !== message.payload.workspaceId)
          throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        proof.confirm();
      }
      return message;
    } catch (error) {
      const code =
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_SUBMODULE_STALE_SELECTION";
      return {
        type: "rpc_error",
        payload: {
          requestId: message.payload.requestId,
          requestType:
            message.type === "git.tools.execute.response"
              ? "git.tools.execute.request"
              : "git.tools.read.request",
          code,
          error: code,
        },
      };
    }
  };
  const handler = (message: SessionInboundMessage): Promise<void> | undefined => {
    if (message.type !== "git.tools.read.request" && message.type !== "git.tools.execute.request")
      return undefined;
    return (async () => {
      try {
        if (message.type === "git.tools.read.request") {
          const result =
            message.query.kind === "maintenance"
              ? await maintenance.handle(message.workspaceId, message.query)
              : await service.read(message.workspaceId, message.query);
          ports.emit({
            type: "git.tools.read.response",
            payload: { requestId: message.requestId, workspaceId: message.workspaceId, result },
          });
        } else {
          const result = await service.execute(
            message.workspaceId,
            message.operation,
            message.expectedHead,
            message.expectedState,
          );
          executions.set(result.snapshot, {
            workspaceId: message.workspaceId,
            confirm: () =>
              service.confirmWorktreeEffectDelivery(message.workspaceId, result.snapshot),
          });
          ports.emit({
            type: "git.tools.execute.response",
            payload: { requestId: message.requestId, workspaceId: message.workspaceId, ...result },
          });
        }
      } catch (e) {
        const code =
          e instanceof GitToolsError || e instanceof GitMaintenanceError
            ? e.code
            : "GIT_TOOLS_INVALID_REQUEST";
        ports.emit({
          type: "rpc_error",
          payload: { requestId: message.requestId, requestType: message.type, code, error: code },
        });
      }
    })();
  };
  return Object.assign(handler, {
    confirmDelivery,
    captureWorktreeSource: ports.worktreeLifecycle?.capture,
    dispose: async () => {
      await maintenance.dispose();
      await service.dispose();
    },
    revokeNetwork: () => service.revokeNetwork(),
    replayRuntimeAvailable: () => service.replayRuntimeAvailable(),
    refreshReplayReadiness: () => service.refreshReplayReadiness(),
    prepareLocalBranchRename: (
      workspaceId: string,
      previousBranch: string,
      newName: string,
      repositoryCwd: string,
    ) => service.prepareLocalBranchRename(workspaceId, previousBranch, newName, repositoryCwd),
  });
}
