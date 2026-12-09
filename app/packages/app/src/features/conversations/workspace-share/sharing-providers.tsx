import type { ReactNode } from "react";
import { WorkspaceShareProvider } from "./context";

/** Sharing a chat: one link, view only or able to send, for other people. */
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
    <WorkspaceShareProvider serverId={serverId} agentId={agentId} enabled={enabled}>
      {children}
    </WorkspaceShareProvider>
  );
}
