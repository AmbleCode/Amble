import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { ManagerView } from "../state";

export {
  managerUnavailableReason,
  assertManagerSubmission,
  assertManagerCreationSubmission,
} from "../readiness";

/** Composer-facing role contract; no task, artifact, navigation or screen imports. */
export const WorkspaceManagerContext = createContext<{
  serverId: string;
  model: ManagerView;
} | null>(null);
export function ManagerWorkspaceProvider({
  serverId,
  model,
  children,
}: {
  serverId: string;
  model: ManagerView;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ serverId, model }), [model, serverId]);
  return (
    <WorkspaceManagerContext.Provider value={value}>{children}</WorkspaceManagerContext.Provider>
  );
}
export function useManagerConversationRole(serverId: string, agentId: string): boolean {
  const global = useContext(WorkspaceManagerContext);
  return Boolean(
    global &&
    global.serverId === serverId &&
    global.model.getState().snapshot?.manager.agentId === agentId,
  );
}
