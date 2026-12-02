import type { ReactNode } from "react";
import { ChatSharingProviders } from "@/features/conversations/workspace-share";
import { ChatReactionsProvider } from "./provider";

/** What a conversation's messages offer beyond reading them: sharing and reactions. */
export function ChatMessageActions({
  serverId,
  agentId,
  readOnly,
  children,
}: {
  serverId: string;
  agentId: string;
  readOnly: boolean;
  children: ReactNode;
}) {
  return (
    <ChatSharingProviders serverId={serverId} agentId={agentId} enabled={!readOnly}>
      <ChatReactionsProvider serverId={serverId} agentId={agentId} readOnly={readOnly}>
        {children}
      </ChatReactionsProvider>
    </ChatSharingProviders>
  );
}
