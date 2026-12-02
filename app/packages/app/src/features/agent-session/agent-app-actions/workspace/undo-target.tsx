import { useRetainedPanelActive } from "@/components/retained-panel";
import { useEffect, useRef } from "react";
import { useAgentWorkflowTarget } from "@/features/agent-session/agent-workflow-navigation";
import { useWorkspaceReviewEntry } from "@/features/review/review-packet/entry/index";

export interface AgentUndoIdentity {
  serverId: string;
  agentId: string;
  messageId: string;
}

function undoMessageLabel(messageId: string): string {
  return messageId
    .slice(0, 160)
    .split("")
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("");
}

/** The message menu supplies only its choices opener, never preview or restore. */
export function AgentUndoWorkflowTarget({
  identity,
  available,
  open,
}: {
  identity: AgentUndoIdentity;
  available: boolean;
  open(): boolean;
}) {
  const entry = useWorkspaceReviewEntry();
  const panelActive = useRetainedPanelActive();
  const active = Boolean(
    panelActive &&
    entry?.target.serverId === identity.serverId &&
    entry.target.agentId === identity.agentId,
  );
  const key = JSON.stringify([
    identity.serverId,
    identity.agentId,
    identity.messageId,
    entry?.target.workspaceId,
  ]);
  const latest = useRef({ key, active, available, open });
  latest.current = { key, active, available, open };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useAgentWorkflowTarget({
    serverId: identity.serverId,
    workspaceId: entry?.target.workspaceId ?? "",
    agentId: identity.agentId,
    kind: "undo",
    title: `Review Undo for message ${undoMessageLabel(identity.messageId)}`,
    active,
    status: available ? "available" : "unavailable",
    open: () =>
      mounted.current &&
      latest.current.key === key &&
      latest.current.active &&
      latest.current.available &&
      latest.current.open(),
  });
  return null;
}
