import { useSessionStore } from "@/stores/session-store";
import { relayNeedsPaidPlan } from "./gate";

/** True when the selected computer is on Free, where the relay is not available. */
export function useRelayNeedsPaidPlan(serverId: string): boolean {
  return useSessionStore((state) =>
    relayNeedsPaidPlan(state.sessions[serverId]?.serverInfo?.hostTier),
  );
}
