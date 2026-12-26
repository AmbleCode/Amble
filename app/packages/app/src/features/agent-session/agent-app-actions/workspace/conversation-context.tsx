import { createContext, useContext, useMemo, type ReactNode } from "react";

export interface WorkspaceConversationTarget {
  serverId: string;
  workspaceId: string;
  agentId: string;
}

const WorkspaceConversationContext = createContext<WorkspaceConversationTarget | null>(null);

/** The workspace's focused conversation, for targets registered by its message menus. */
export function WorkspaceConversationProvider({
  target,
  active,
  children,
}: {
  target: WorkspaceConversationTarget | null;
  active: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => (active ? target : null), [active, target]);
  return <WorkspaceConversationContext value={value}>{children}</WorkspaceConversationContext>;
}

export function useWorkspaceConversation() {
  return useContext(WorkspaceConversationContext);
}
