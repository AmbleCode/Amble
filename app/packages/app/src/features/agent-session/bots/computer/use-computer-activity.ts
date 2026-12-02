import { useMemo } from "react";
import { useSessionStore } from "@/stores/session-store";
import { deriveComputerActivity, type ComputerActivityRow } from "./computer-activity";

const EMPTY: never[] = [];

/**
 * The Bot's recent computer activity from its conversation's loaded timeline. Selecting the two
 * stream arrays (stable until the timeline changes) keeps the subscription cheap; the feed is
 * re-derived only when the conversation actually changes. Nothing is stored here.
 */
export function useComputerActivity(
  serverId: string | null,
  agentId: string | null,
): ComputerActivityRow[] {
  const tail = useSessionStore((state) =>
    serverId && agentId ? state.sessions[serverId]?.agentStreamTail.get(agentId) : undefined,
  );
  const head = useSessionStore((state) =>
    serverId && agentId ? state.sessions[serverId]?.agentStreamHead.get(agentId) : undefined,
  );
  return useMemo(() => deriveComputerActivity(tail ?? EMPTY, head ?? EMPTY), [tail, head]);
}
