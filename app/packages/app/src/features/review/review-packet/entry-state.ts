import type { Agent } from "@/stores/session-store";

type ReviewAgent = Pick<
  Agent,
  "archivedAt" | "status" | "lastUserMessageAt" | "pendingPermissions"
>;

export interface ReviewEntryInput {
  agent: ReviewAgent | null;
  canReview: boolean;
  matchesScope: boolean;
  turnActive: boolean;
  connected: boolean;
  synchronized: boolean;
}

export type ReviewEntryState = "hidden" | "offline" | "updating" | "ready";

/** Reviewing does not certify completion, acknowledge attention, or start any work. */
export function reviewEntryState(input: ReviewEntryInput): ReviewEntryState {
  const { agent } = input;
  if (
    !input.canReview ||
    !input.matchesScope ||
    !agent ||
    agent.archivedAt ||
    !agent.lastUserMessageAt ||
    agent.pendingPermissions.length ||
    input.turnActive ||
    agent.status === "running" ||
    agent.status === "initializing"
  )
    return "hidden";
  if (!input.connected) return "offline";
  if (!input.synchronized) return "updating";
  return "ready";
}
