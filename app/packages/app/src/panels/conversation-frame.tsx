import type { ReactNode } from "react";
import { ManagerConversation, ManagerReturn } from "@/features/manager-suite/manager/project/index";

/**
 * The frame around a chat, the same elements for a draft and for the agent it creates. A frame that
 * only wraps agents remounts the timeline when the draft's tab retargets, so the sent row blinks.
 */
export function ConversationFrame({
  serverId,
  workspaceId,
  tabId,
  agentId,
  children,
}: {
  serverId: string;
  workspaceId: string;
  tabId: string;
  /** Absent while the chat is a draft. */
  agentId: string | undefined;
  children: ReactNode;
}) {
  return (
    <ManagerConversation serverId={serverId} workspaceId={workspaceId} agentId={agentId ?? tabId}>
      {agentId ? <ManagerReturn serverId={serverId} agentId={agentId} /> : null}
      {children}
    </ManagerConversation>
  );
}
