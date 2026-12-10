import type { Logger } from "pino";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { localOwnerPrincipal } from "../../../server/authorization/local-owner.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { FinishedSubagentCleanup } from "../../agent-session/subagent-cleanup/index.js";
import type { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { ContextHandoffAuthority } from "./authority.js";
import { ContextHandoffService } from "./service.js";

interface Dependencies {
  agentManager: AgentManager;
  config: Pick<DaemonConfigStore, "get" | "onChange">;
  workspaces: Pick<WorkspaceRegistry, "get">;
  projects: Pick<ProjectRegistry, "get">;
  access: Pick<RemoteAccess, "requirePrincipal">;
  /** False while a test bridge owns the chats. */
  handoffAllowed: boolean;
  logger: Pick<Logger, "warn">;
}

/**
 * Host owners of the two chat settings: automatic context handoff and auto-archive of
 * finished subagents. The agent manager exists before its dependencies do, so the
 * callbacks it needs are safe to call before `connect`.
 */
export function createHostConversationFeatures() {
  let handoff: ContextHandoffService | undefined;
  let authority: ContextHandoffAuthority | undefined;
  let cleanup: FinishedSubagentCleanup | undefined;
  let unsubscribeConfig: (() => void) | undefined;
  return {
    isTransitioning: (agentId: string) => handoff?.isTransitioning(agentId) ?? false,
    revokePrincipal: (principalId: string) => handoff?.revokePrincipal(principalId),
    invalidateWorkspace: (workspaceId: string) => authority?.invalidateWorkspace(workspaceId),
    invalidateProject: (projectId: string) => authority?.invalidateProject(projectId),
    connect(host: Dependencies): void {
      const { agentManager, config, logger } = host;
      const approvals = new ContextHandoffAuthority({
        workspaces: host.workspaces,
        projects: host.projects,
        requirePrincipal: (id) => localOwnerPrincipal(id) ?? host.access.requirePrincipal(id),
        isRemoteModelProvider: (provider) => agentManager.isRemoteModelProvider(provider),
      });
      authority = approvals;
      handoff = new ContextHandoffService({
        manager: agentManager,
        enabled: () => host.handoffAllowed && config.get().autoContextHandoff === true,
        reuseChat: () => true,
        authorize: approvals.authorize,
        assertAuthority: approvals.assert,
        runOptions: approvals.runOptions,
        report: (code, agentId) =>
          logger.warn({ code, agentId }, "Automatic context handoff stopped"),
        transferGoal: (sourceId, targetId, options) =>
          agentManager.transferGoalForContextHandoff(sourceId, targetId, options),
        sourceGoalOptions: (agentId, options) =>
          agentManager.goalOptionsForContextHandoffSource(agentId, options),
        releaseContinuation: (agentId, failedGoal) =>
          agentManager.wakeGoalContinuation(agentId, failedGoal),
      });
      unsubscribeConfig = config.onChange(() => handoff?.configurationChanged());
      cleanup = new FinishedSubagentCleanup({
        manager: agentManager,
        enabled: () => config.get().autoArchiveFinishedSubagents === true,
        report: (agentId) =>
          logger.warn(
            { code: "SUBAGENT_AUTO_ARCHIVE_FAILED", agentId },
            "Could not archive finished subagent",
          ),
      });
    },
    async close(): Promise<void> {
      handoff?.close();
      cleanup?.close();
      unsubscribeConfig?.();
      await cleanup?.settled();
    },
  };
}
