import { useEffect, useState } from "react";
import type { BotLiveBrowserResult } from "@getpaseo/protocol/bot-live-browser";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppVisible } from "@/hooks/use-app-visible";
import { useHostFeature } from "@/runtime/host-features";
import { getHostRuntimeStore, useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

export const DRIVING_POLL_MS = 1_500;
export const WATCHING_POLL_MS = 3_000;
export const FAILED_POLL_MS = 10_000;

export type AgentBrowserView = Pick<BotLiveBrowserResult, "frame" | "paused"> & {
  browserId: string;
};

export function useAgentRunning(serverId: string, agentId: string): boolean {
  return useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.status === "running";
  });
}

/**
 * The browser this agent is driving now, or null. Asks only while the answer can be seen: the agent
 * is running, this panel and the app are on screen, the computer offers it and the caller wants it
 * (ADR-0362).
 */
export function useAgentBrowserView(
  serverId: string,
  agentId: string,
  wanted = true,
): AgentBrowserView | null {
  const running = useAgentRunning(serverId, agentId);
  // COMPAT(agentBrowserPreview): added 2026-11-28, remove the gate no earlier than 2027-11-28.
  const supported = useHostFeature(serverId, "agentBrowserPreview");
  const online = useHostRuntimeConnectionStatus(serverId) === "online";
  const appVisible = useAppVisible();
  const panelActive = useRetainedPanelActive();
  const enabled = wanted && running && supported && online && appVisible && panelActive;
  const key = `${serverId}\n${agentId}`;
  const [answer, setAnswer] = useState<{ key: string; view: AgentBrowserView | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One request at a time; a late answer for another chat is dropped.
    const ask = async () => {
      let view: AgentBrowserView | null = null;
      let wait = FAILED_POLL_MS;
      try {
        const client = getHostRuntimeStore().getClient(serverId);
        const result = await client?.botLiveBrowser({ action: "preview", botId: agentId });
        if (result) {
          view = result.preview
            ? { browserId: result.preview.browserId, frame: result.frame, paused: result.paused }
            : null;
          wait = view ? DRIVING_POLL_MS : WATCHING_POLL_MS;
        }
      } catch {
        // No picture is the truthful answer while the computer cannot give one.
      }
      if (stopped) return;
      setAnswer({ key, view });
      timer = setTimeout(() => void ask(), wait);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
      setAnswer(null);
    };
  }, [agentId, enabled, key, serverId]);

  return enabled && answer?.key === key ? answer.view : null;
}
