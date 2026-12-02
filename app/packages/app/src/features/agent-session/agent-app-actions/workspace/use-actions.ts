import { useEffect, useRef } from "react";
import {
  useAgentFileDownloadTarget,
  useAgentWorkflowTarget,
} from "@/features/agent-session/agent-workflow-navigation";

interface WorkspaceActionsInput {
  serverId: string;
  workspaceId: string;
  agentId?: string;
  workspaceRoot: string;
  authorityKey: string;
  active: boolean;
  current(): boolean;
  openReview(): void;
}

/** Prepares review; downloads stay unavailable without original-source authority. */
export function useAgentWorkspaceActions(input: WorkspaceActionsInput): void {
  const key = JSON.stringify([
    input.serverId,
    input.workspaceId,
    input.agentId,
    input.workspaceRoot,
    input.authorityKey,
  ]);
  const latest = useRef({ input, key });
  latest.current = { input, key };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const status = input.current() ? "available" : "unavailable";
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
  useAgentWorkflowTarget({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
    agentId: input.agentId,
    kind: "review-result",
    title: "Review result",
    active: input.active,
    status,
    open: () => {
      if (
        !mounted.current ||
        latest.current.key !== key ||
        !latest.current.input.active ||
        !latest.current.input.current()
      )
        return false;
      latest.current.input.openReview();
      return true;
    },
  });
}
