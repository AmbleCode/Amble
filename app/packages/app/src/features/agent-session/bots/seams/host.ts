// The one host the shared Bots screens read from and write to, and the narrow part of the daemon
// client the seams may use. The new Bots frame binds the host; seams never open a channel of their
// own and never pick a host themselves.
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { ApiError, fromHostError, hostUnavailable, outcomeUnknown } from "./errors";

/**
 * The daemon client calls the seams use: existing host messages only. Each write here is checked
 * by the host against the person's permissions; the seams never decide what is allowed.
 */
export type SeamClient = Pick<
  DaemonClient,
  | "getLastServerInfoMessage"
  | "fetchAgent"
  | "songBots"
  | "songOwnerApprovals"
  | "songRuntime"
  | "songKnowledge"
  | "scheduleList"
  | "scheduleInspect"
  | "scheduleCreate"
  | "scheduleUpdate"
  | "schedulePause"
  | "scheduleResume"
  | "scheduleDelete"
  | "scheduleRunOnce"
  | "cancelAgent"
  | "sendAgentMessage"
  | "respondToPermission"
>;

/** A question an agent asked the person, as the app's session store holds it. */
export interface SeamQuestion {
  /** The pending permission request's id. */
  id: string;
  agentId: string;
  question: string;
  createdAt: number;
  /**
   * Where a typed answer goes (the question's header) when the request asks exactly one question;
   * absent when it asks several or offers choices, which are answered in the chat instead.
   */
  answerKey?: string;
  /** The request's own input, sent back with the answer as the chat's question card does. */
  input?: Readonly<Record<string, unknown>>;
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
  /**
   * Deletes a Bot the way Amble's own Delete bot does: Space grants are revoked on every computer
   * first and each computer's schedules for it go with it. The frame binds it to that path; without
   * it a shared screen cannot delete a Bot.
   */
  removeBot?: (botId: string) => Promise<void>;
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

/**
 * Sends one change to the bound host. A refusal the host names (`SONG_BOTS_DENIED`) is certain and
 * keeps its code. Anything else once the request may have left, a dropped connection or a host
 * swapped while it was out, is an uncertain outcome (`unknownCode`, 409): the screen checks before
 * trying again and never repeats the change by itself.
 */
export async function sendToHost<Result>(
  unknownCode: string,
  send: (client: SeamClient) => Promise<Result>,
): Promise<Result> {
  const host = requireHost();
  let result: Result;
  try {
    result = await send(host.client);
  } catch (error) {
    const refusal = fromHostError(error);
    if (refusal.code) throw refusal;
    throw outcomeUnknown(unknownCode);
  }
  if (bound?.client !== host.client) throw outcomeUnknown(unknownCode);
  return result;
}
