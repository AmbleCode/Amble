import { useBrowserStore } from "@/desktop/browser/store";
import { useSessionStore } from "@/stores/session-store";
import type { BotsWorkspaceTarget } from "./model";

/**
 * The browser tab to show for a bot: one its current conversation's agent opened, and only while
 * that agent is running. Tabs a person opened carry no agent id and never qualify.
 */
export function useWorkingAgentBrowserId(target: BotsWorkspaceTarget | null): string | null {
  const agentId = target?.agentId ?? null;
  const serverId = target?.serverId ?? null;
  const working = useSessionStore((state) => {
    if (!agentId || !serverId) return false;
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.status === "running";
  });
  return useBrowserStore((state) => {
    if (!agentId || !working) return null;
    let found: { browserId: string; createdAt: number } | null = null;
    for (const browser of Object.values(state.browsersById)) {
      if (browser.createdByAgentId !== agentId) continue;
      if (!found || browser.createdAt > found.createdAt) found = browser;
    }
    return found?.browserId ?? null;
  });
}
