import { useEffect, useReducer } from "react";
import { isAgentNotificationMuted } from "@getpaseo/protocol/agent-notifications";
import { useNotificationPreferences } from "./preferences";

/** Repaint an open menu at expiry; delivery independently checks the actual deadline. */
export function useAgentMute(serverId: string, agentId: string) {
  const mutes = useNotificationPreferences((state) => state.agentMutes[serverId]);
  const until = mutes?.[agentId];
  const muted = isAgentNotificationMuted(mutes, agentId);
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    if (typeof until !== "number") return;
    const remaining = until - Date.now();
    if (remaining <= 0) {
      if (muted) refresh();
      return;
    }
    // Persisted timestamps can exceed a JS timer's maximum delay.
    const timer = setTimeout(refresh, Math.min(remaining, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [until, muted, revision]);
  return { until, muted };
}
