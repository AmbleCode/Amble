import type { ReactNode } from "react";
import { ChatShareProvider } from "@/features/conversations/chat-share";
import { WorkspaceShareProvider } from "./context";

/** The ways of sharing a chat: a copy for another agent, or a link to it for other people. */
export function ChatSharingProviders({
  serverId,
  agentId,
  enabled,
  children,
}: {
  serverId: string;
  agentId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <ChatShareProvider serverId={serverId} agentId={agentId} enabled={enabled}>
      <WorkspaceShareProvider serverId={serverId} agentId={agentId} enabled={enabled}>
        {children}
      </WorkspaceShareProvider>
    </ChatShareProvider>
  );
}
