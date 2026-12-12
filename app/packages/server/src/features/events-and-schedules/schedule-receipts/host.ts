import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import { isLocalOwnerPrincipalId } from "../../../server/authorization/local-owner.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import {
  createScheduleReceiptAuthority,
  createScheduleReceiptTimeline,
  createScheduleReceiptWriter,
  type ScheduleReceiptPorts,
} from "./index.js";

/** Writes scheduled-run receipts into the originating chat under that chat's current authority. */
export function createHostScheduleReceiptWriter(host: {
  agentManager: AgentManager;
  agentStorage: Pick<AgentStorage, "get">;
  workspaces: Pick<WorkspaceRegistry, "get">;
  projects: Pick<ProjectRegistry, "get">;
  access: Pick<RemoteAccess, "requirePrincipal">;
}) {
  const { agentManager } = host;
  const mayAutomate = (principalId: string | null) => {
    if (!principalId || isLocalOwnerPrincipalId(principalId)) return true;
    try {
      const principal = host.access.requirePrincipal(principalId);
      return !principal.developer && principal.permissions.includes("automation.manage");
    } catch {
      return false;
    }
  };
  const ports: Pick<ScheduleReceiptPorts, "scope" | "allowed" | "workspaceCurrent"> = {
    scope: async (agentId) => {
      const agent = agentManager.getAgent(agentId) ?? (await host.agentStorage.get(agentId));
      if (!agent) return null;
      return {
        workspaceId: agent.workspaceId ?? null,
        ownerKey: JSON.stringify(agent.owner ?? null),
        principalId:
          agent.owner?.kind === "device"
            ? agent.owner.principalId
            : (agent.restartRecovery?.principalId ?? null),
        active: !agent.internal && !("archivedAt" in agent && agent.archivedAt),
        foreignExecution: agent.owner?.kind === "daemon",
      };
    },
    allowed: async (scope) => mayAutomate(scope.principalId),
    workspaceCurrent: async (workspaceId) => {
      const workspace = await host.workspaces.get(workspaceId);
      if (!workspace || workspace.archivedAt) return false;
      if (!workspace.projectId) return true;
      const project = await host.projects.get(workspace.projectId);
      return !!project && !project.archivedAt;
    },
  };
  return createScheduleReceiptWriter({
    ...ports,
    ...createScheduleReceiptTimeline({
      authorize: createScheduleReceiptAuthority(ports),
      loaded: (agentId) => !!agentManager.getAgent(agentId),
      // Unlike a general purpose:'history' resume, this owner never calls a
      // legacy provider adapter to obtain or refresh native history.
      loadStoredHistory: (agentId) => agentManager.loadStoredAgentHistory(agentId),
      readCommitted: async (agentId) => (await agentManager.readCommittedTimeline(agentId)).rows,
      append: (agentId, item) => agentManager.appendTimelineItem(agentId, item),
      assertCurrent: (receipt, original) => {
        const current = agentManager.getAgent(receipt.agentId);
        const principalId =
          current?.owner?.kind === "device"
            ? current.owner.principalId
            : (current?.restartRecovery?.principalId ?? null);
        if (
          !current ||
          current.internal ||
          (current.workspaceId ?? null) !== receipt.workspaceId ||
          JSON.stringify(current.owner ?? null) !== original.ownerKey ||
          principalId !== original.principalId ||
          !mayAutomate(principalId)
        )
          throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
      },
    }),
  });
}
