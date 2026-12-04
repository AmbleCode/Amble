// The one host the shared Bots screens read from and write to, and the narrow part of the daemon
// client the seams may use. The new Bots frame binds the host; seams never open a channel of their
// own and never pick a host themselves.
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { ApiError, fromHostError, hostUnavailable } from "./errors";

/** The daemon client calls the seams use: existing host messages only. */
export type SeamClient = Pick<
  DaemonClient,
  | "getLastServerInfoMessage"
  | "songBots"
  | "songOwnerApprovals"
  | "songRuntime"
  | "songKnowledge"
  | "scheduleList"
  | "scheduleInspect"
>;

/** A question an agent asked the person, as the app's session store holds it. */
export interface SeamQuestion {
  id: string;
  agentId: string;
  question: string;
  createdAt: number;
}

/** What the app knows about one agent it has loaded. */
export interface SeamAgent {
  id: string;
  title: string | null;
  running: boolean;
  updatedAt: number;
  lastMessage: string | null;
}

/** The host the shared screens work with. */
export interface SeamHost {
  serverId: string;
  client: SeamClient;
  /** The agents the app has loaded for this host; the seams only read them. */
  agents?: () => readonly SeamAgent[];
  /** Questions agents are waiting on, from loaded agents only. */
  questions?: () => readonly SeamQuestion[];
}

let bound: SeamHost | null = null;

/** Bind the host the shared screens use; `null` when none is connected. */
export function bindSeamHost(host: SeamHost | null): void {
  bound = host;
}

export function currentSeamHost(): SeamHost | null {
  return bound;
}

/** The bound host, or the "connect a computer" refusal. */
export function requireHost(): SeamHost {
  if (!bound) throw hostUnavailable();
  return bound;
}

/**
 * Asks the bound host and turns its refusal into the shared screens' refusal. A host swapped while
 * the request was out is an uncertain answer, never a silent success.
 */
export async function askHost<Result>(
  ask: (client: SeamClient) => Promise<Result>,
): Promise<Result> {
  const host = requireHost();
  try {
    const result = await ask(host.client);
    if (bound?.client !== host.client) {
      throw new ApiError("The computer changed while this was loading.", 409, "HOST_CHANGED");
    }
    return result;
  } catch (error) {
    throw fromHostError(error);
  }
}
