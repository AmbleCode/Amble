import { useEffect, useState } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppVisible } from "@/hooks/use-app-visible";
import { useHostFeature } from "@/runtime/host-features";
import { getHostRuntimeStore, useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

export const DRIVING_POLL_MS = 1_500;
export const WATCHING_POLL_MS = 3_000;
export const FAILED_POLL_MS = 10_000;

export interface AgentAppView {
  kind: "native" | "web";
  /** Native: the preview id. Web: the browser tab id. */
  id: string;
  platform: string | null;
  device: string | null;
  frameId: string | null;
  frame: { dataBase64: string; mimeType: string; width: number; height: number } | null;
  paused: string | null;
}

function same(left: AgentAppView | null, right: AgentAppView | null): boolean {
  if (!left || !right) return left === right;
  return (
    left.kind === right.kind &&
    left.id === right.id &&
    left.platform === right.platform &&
    left.device === right.device &&
    left.frameId === right.frameId &&
    left.paused === right.paused
  );
}

export function useAgentRunning(serverId: string, agentId: string): boolean {
  return useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.status === "running";
  });
}

/**
 * The app or web preview this agent is driving now, or null. Asks only while the answer can be seen
 * and may be given: the agent is running, this panel and the app are on screen, and this person
 * manages a computer that offers it.
 */
export function useAgentAppView(serverId: string, agentId: string): AgentAppView | null {
  const running = useAgentRunning(serverId, agentId);
  // COMPAT(agentPreviewActivity): added in Amble 0.2.10, remove the gate with the host floor.
  const supported = useHostFeature(serverId, "agentPreviewActivity");
  const offered = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const online = useHostRuntimeConnectionStatus(serverId) === "online";
  const appVisible = useAppVisible();
  const panelActive = useRetainedPanelActive();
  const enabled = running && supported && offered && online && appVisible && panelActive;
  const key = `${serverId}\n${agentId}`;
  const [answer, setAnswer] = useState<{ key: string; view: AgentAppView | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The picture held now; the host sends one only when it changes.
    let held: AgentAppView | null = null;
    // One request at a time; a late answer for another chat is dropped.
    const ask = async () => {
      let view: AgentAppView | null = null;
      let wait = FAILED_POLL_MS;
      try {
        const client = getHostRuntimeStore().getClient(serverId);
        const result = await client?.getAgentPreviewActivity(agentId, held?.frameId ?? null);
        if (result) {
          const { preview, frameId, frame, paused } = result;
          view = preview
            ? {
                ...preview,
                frameId,
                frame: frame ?? (frameId && held?.frameId === frameId ? held.frame : null),
                paused,
              }
            : null;
          wait = view ? DRIVING_POLL_MS : WATCHING_POLL_MS;
        }
      } catch {
        // No card is the truthful answer while the computer cannot give one.
      }
      if (stopped) return;
      held = view;
      setAnswer((last) => (last?.key === key && same(last.view, view) ? last : { key, view }));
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
