import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import { workspaceTabTargetsEqual } from "@/workspace-tabs/identity";

export interface CloseSubagentSnapshot {
  workspaceKey: string;
  target: WorkspaceTabTarget;
  tabIds: string[];
  client: unknown;
  releaseOpenTabLabel: boolean;
}

export interface CloseSubagentDeps {
  read(): CloseSubagentSnapshot | null;
  releaseOpenTabLabel(snapshot: CloseSubagentSnapshot): Promise<void>;
  closeTabs(snapshot: CloseSubagentSnapshot): void;
  reportError(error: unknown): void;
}

/** Closing is presentation only. Never stop or archive a provider's running work. */
export async function requestCloseSubagent(deps: CloseSubagentDeps): Promise<void> {
  const before = deps.read();
  if (!before?.tabIds.length) return;
  try {
    if (before.releaseOpenTabLabel) await deps.releaseOpenTabLabel(before);
    const current = deps.read();
    if (
      !current ||
      current.workspaceKey !== before.workspaceKey ||
      current.client !== before.client ||
      !workspaceTabTargetsEqual(current.target, before.target)
    )
      return;
    const tabIds = current.tabIds.filter((id) => before.tabIds.includes(id));
    if (tabIds.length) deps.closeTabs({ ...current, tabIds });
  } catch (error) {
    deps.reportError(error);
  }
}
