import { useEffect, useState } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppVisible } from "@/hooks/use-app-visible";
import { useHostFeature } from "@/runtime/host-features";
import { getHostRuntimeStore, useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useDesktopWatching } from "./watch";

export const DRIVING_POLL_MS = 1_500;
export const WATCHING_POLL_MS = 3_000;
export const FAILED_POLL_MS = 10_000;

export interface AgentDesktopView {
  app: string;
  screenId: string | null;
  frame: { dataBase64: string; mimeType: string; width: number; height: number } | null;
  paused: string | null;
}

export function useAgentRunning(serverId: string, agentId: string): boolean {
  return useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.status === "running";
  });
}

/**
 * The screen of the computer this agent is controlling now, or null. Asks only while the answer can
 * be seen and may be given: the agent is running, this panel and the app are on screen, Remote
 * Desktop is not already open on it, and this person manages a computer that offers it. A frame is
 * held only while it is on screen.
 */
export function useAgentDesktopView(serverId: string, agentId: string): AgentDesktopView | null {
  const running = useAgentRunning(serverId, agentId);
  // COMPAT(computerDesktopPreview): added in Amble 0.2.6, remove the gate with the host floor.
  const supported = useHostFeature(serverId, "computerDesktopPreview");
  const offered = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return (
      info?.features?.computerUse?.enabled === true &&
      info.permissions?.includes("daemon.manage") === true
    );
  });
  const online = useHostRuntimeConnectionStatus(serverId) === "online";
  const appVisible = useAppVisible();
  const panelActive = useRetainedPanelActive();
  const viewerOpen = useDesktopWatching((state) => state.open > 0);
  const enabled =
    running && supported && offered && online && appVisible && panelActive && !viewerOpen;
  const key = `${serverId}\n${agentId}`;
  const [answer, setAnswer] = useState<{ key: string; view: AgentDesktopView | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One request at a time; a late answer for another chat is dropped.
    const ask = async () => {
      let view: AgentDesktopView | null = null;
      let wait = FAILED_POLL_MS;
      try {
        const client = getHostRuntimeStore().getClient(serverId);
        const result = await client?.getComputerDesktopPreview(agentId);
        if (result && !result.error) {
          view = result.app
            ? {
                app: result.app,
                screenId: result.screenId,
                frame: result.frame,
                paused: result.paused,
              }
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
