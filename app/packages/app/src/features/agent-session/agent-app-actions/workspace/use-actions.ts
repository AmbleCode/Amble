import { useAgentFileDownloadTarget } from "@/features/agent-session/agent-workflow-navigation";

interface WorkspaceActionsInput {
  serverId: string;
  workspaceId: string;
  agentId?: string;
  active: boolean;
}

/** Downloads stay unavailable without original-source authority. */
export function useAgentWorkspaceActions(input: WorkspaceActionsInput): void {
  useAgentFileDownloadTarget({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
    agentId: input.agentId,
    title: "Download a workspace file to this device",
    active: input.active,
    status: "unavailable",
    reason: "workflow_download_original_authority_unavailable",
    // A receiving Owner's session cannot stand in for the requesting agent's
    // project/source policy. No save/file/token port is mounted here.
    requestDownload: async ({ requestId }) => ({
      requestId,
      status: "failed",
      code: "workflow_download_unavailable",
    }),
  });
}
