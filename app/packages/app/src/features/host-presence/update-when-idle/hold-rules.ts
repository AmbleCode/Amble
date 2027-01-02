// Amble: the rules for holding the desktop app's update while local agents work.
// Adapted from the "update when idle" pull request getpaseo/paseo#13444 (Apache-2.0).
import { isAgentBusy } from "@getpaseo/protocol/agent-state-bucket";
import type { Agent } from "@/stores/session-store";

/** Agents must stay idle this long, so a handoff between two turns is not taken for idle. */
export const IDLE_INSTALL_SETTLE_MS = 3_000;

type BusyInput = Pick<
  Agent,
  "status" | "archivedAt" | "turn" | "backgroundWork" | "waitingOn" | "pendingPermissions"
>;

/** Work that restarting the local host would cut off. */
export function isAgentHoldingUpdate(agent: BusyInput): boolean {
  if (agent.archivedAt != null) return false;
  if (agent.status === "initializing") return true;
  if (agent.pendingPermissions.length > 0) return true;
  if (isAgentBusy(agent)) return true;
  return agent.turn != null && agent.turn.phase !== "idle";
}

export interface UpdateHoldInput {
  /** False until the app knows whether it has a local host. */
  localHostKnown: boolean;
  localServerId: string | null;
  /** Null while the local host's settings or agents are not loaded. */
  setting: boolean | null;
  busyAgents: number | null;
}

/** Unknown state holds the update: installing over a working agent cannot be undone. */
export function mustHoldUpdate(input: UpdateHoldInput): boolean {
  if (!input.localHostKnown) return true;
  if (input.localServerId === null) return false;
  if (input.setting === false) return false;
  return input.setting === null || input.busyAgents !== 0;
}
