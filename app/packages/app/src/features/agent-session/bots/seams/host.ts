// The one host the shared Bots screens read from and write to, and the narrow part of the daemon
// client the seams may use. The new Bots frame binds the host; seams never open a channel of their
// own and never pick a host themselves.
//
// Shared sources never import this module (`upstream/base/layout.test.ts`). What is bound here is a
// frozen copy that holds only the calls below, never the frame's live daemon client.
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { ApiError, fromHostError, hostUnavailable, outcomeUnknown } from "./errors";

/**
 * The daemon client calls the seams use: existing host messages only. Each write here is checked
 * by the host against the person's permissions; the seams never decide what is allowed.
 */
export const SEAM_CLIENT_METHODS = [
  "getLastServerInfoMessage",
  "fetchAgent",
  // Read only here: the computer's History search, for words said in a Bot's chats.
  "fetchAgentHistory",
  "bots",
  "botOwnerApprovals",
  "botRuntime",
  "botKnowledge",
  // Read only here: what a Bot's responsibilities and tracked pages say. Their changes are made in
  // their own panels, never by a shared screen.
  "botResponsibilities",
  "botTracking",
  // Read only here (`access_read`): which connections a computer has and which each Bot has on.
  // Changing them stays in Amble's own connection settings, which ask the host themselves.
  "botAccess",
  "scheduleList",
  "scheduleInspect",
  "scheduleCreate",
  "scheduleUpdate",
  "schedulePause",
  "scheduleResume",
  "scheduleDelete",
  "scheduleRunOnce",
  "cancelAgent",
  "sendAgentMessage",
  "respondToPermission",
] as const satisfies readonly (keyof DaemonClient)[];

export type SeamClient = Pick<DaemonClient, (typeof SEAM_CLIENT_METHODS)[number]>;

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
  /** The request's own input, as the app last saw it. Answers send the host's copy, read again. */
  input?: Readonly<Record<string, unknown>>;
}

/** What the app knows about one agent it has loaded. */
export interface SeamAgent {
  id: string;
  title: string | null;
  running: boolean;
  updatedAt: number;
  lastMessage: string | null;
  /** The person has not looked at what it did since: the app's own attention mark. */
  unread?: boolean;
  /** Its last run ended in an error. */
  failed?: boolean;
  /** Not finished although not running: starting, or waiting on the person. */
  unsettled?: boolean;
}

/**
 * A project's team chat (its room): the project, the Bots in it and the Coordinator's newest chat.
 * Read from this device's projects; the seams only list it.
 */
export interface SeamRoom {
  /** The project's id. */
  id: string;
  name: string;
  /** The project's Coordinator's id: its own chats are the team's, not a Bot's to list. */
  coordinatorId: string;
  /** The Coordinator (when it exists) first, then the project's Bots, as the saved order has them. */
  botIds: readonly string[];
  /** The agent of the Coordinator's newest chat, when it has one on this computer. */
  agentId: string | null;
  createdAt: number;
}

/**
 * Amble's own Delete bot, as the frame binds it. Both halves are bound together, so a frame that
 * lets a shared screen delete a Bot also asks the person first, with Amble's own words.
 */
export interface SeamBotRemoval {
  /**
   * Asks the person whether to delete the Bot, as Bot settings' Delete bot does
   * (`actions.confirm` with the `botsActions.deleteSpecialist*` words, destructive). True on yes.
   */
  confirm: (bot: { id: string; name: string }) => Promise<boolean>;
  /**
   * Deletes the Bot the way Delete bot does (`actions.deleteSpecialist`): Space grants are revoked
   * on every computer first and each computer's schedules for it go with it.
   */
  remove: (botId: string) => Promise<void>;
}

/**
 * A permission an agent is waiting on that is not a question (a plan, a tool or a mode change).
 * Listed so the person can open its chat; nothing outside the chat can answer it.
 */
export interface SeamRequest {
  /** The pending permission request's id. */
  id: string;
  agentId: string;
  /** What it asks, in the request's own words. */
  summary: string;
  createdAt: number;
}

/** The host the shared screens work with. */
export interface SeamHost {
  serverId: string;
  client: SeamClient;
  /** The agents the app has loaded for this host; the seams only read them. */
  agents?: () => readonly SeamAgent[];
  /** Questions agents are waiting on, from loaded agents only. */
  questions?: () => readonly SeamQuestion[];
  /** The other permissions loaded agents are waiting on, to list only. */
  requests?: () => readonly SeamRequest[];
  /** Amble's Delete bot with its question; without it a shared screen cannot delete a Bot. */
  removeBot?: SeamBotRemoval;
  /** This device's projects as team chats; without it no team chat is listed. */
  rooms?: () => readonly SeamRoom[];
  /** This device's Bots order, first to last (the order a person dragged them into). */
  botOrder?: () => readonly string[];
  /**
   * Amble's own "Run this task now?" question for a routine, in its words. Without it a shared
   * screen cannot run a routine, so a run never starts without the person's yes.
   */
  confirmRoutineRun?: (routine: { id: string; name: string }) => Promise<boolean>;
  /**
   * Names the Bot the frame started when New Bot opened (an unnamed device Bot with no access).
   * Only the name, the title line, the instructions, the look and the computer are given; what
   * the Bot may do is not part of it. Without it a shared New Bot screen makes the Bot on the host as a whole Bots document.
   */
  nameNewBot?: (fields: SeamNewBotFields) => Promise<SeamNamedBot>;
  /**
   * Makes a group of Bots as one of Amble's projects and returns its id. Without it a shared screen
   * cannot start a group.
   */
  startGroup?: (botIds: readonly string[]) => string;
}

/** What the person typed on New Bot. */
export interface SeamNewBotFields {
  name: string;
  /** What it does, in a line; empty when left out. */
  title: string;
  instructions: string;
  /** The appearance picked; left out for the automatic one. */
  mascot?: string;
  /** The computer picked in Amble's own field; left out when this device has none saved. */
  runsOn?: string;
}

/** The Bot New Bot named. */
export interface SeamNamedBot extends SeamNewBotFields {
  id: string;
}

let bound: SeamHost | null = null;

/** Only the client calls the seams use, bound to the client given, in a frozen object. */
function narrowClient(client: SeamClient): SeamClient {
  const calls: Record<string, unknown> = {};
  for (const name of SEAM_CLIENT_METHODS) {
    const call: unknown = client[name];
    if (typeof call === "function") calls[name] = call.bind(client);
  }
  return Object.freeze(calls) as unknown as SeamClient;
}

/**
 * Binds the host the shared screens use; `null` when none is connected. The frame binds again on
 * every host change: offers, reads in flight and pinned operations belong to the host object bound
 * when they started, and anything that outlives it is refused or reported uncertain.
 */
export function bindSeamHost(host: SeamHost | null): void {
  bound = host
    ? Object.freeze({
        serverId: host.serverId,
        client: narrowClient(host.client),
        ...(host.agents ? { agents: host.agents } : {}),
        ...(host.questions ? { questions: host.questions } : {}),
        ...(host.requests ? { requests: host.requests } : {}),
        ...(host.botOrder ? { botOrder: host.botOrder } : {}),
        ...(host.rooms ? { rooms: host.rooms } : {}),
        ...(host.confirmRoutineRun ? { confirmRoutineRun: host.confirmRoutineRun } : {}),
        ...(host.nameNewBot ? { nameNewBot: host.nameNewBot } : {}),
        ...(host.startGroup ? { startGroup: host.startGroup } : {}),
        ...(host.removeBot
          ? {
              removeBot: Object.freeze({
                confirm: host.removeBot.confirm,
                remove: host.removeBot.remove,
              }),
            }
          : {}),
      })
    : null;
}

export function currentSeamHost(): SeamHost | null {
  return bound;
}

/** The bound host, or the "connect a computer" refusal. */
export function requireHost(): SeamHost {
  if (!bound) throw hostUnavailable();
  return bound;
}

/** A host swapped before a change left: nothing was sent. */
export function hostChanged(): ApiError {
  return new ApiError("The computer changed. Check, then try again.", 409, "HOST_CHANGED");
}

/**
 * Asks a host and turns its refusal into the shared screens' refusal. One operation passes the
 * host it pinned, so every read and save in it goes to that host. A host swapped while the request
 * was out is an uncertain answer, never a silent success.
 */
export async function askHost<Result>(
  ask: (client: SeamClient) => Promise<Result>,
  host: SeamHost = requireHost(),
): Promise<Result> {
  if (bound !== host) throw hostChanged();
  try {
    const result = await ask(host.client);
    if (bound !== host) {
      throw new ApiError("The computer changed while this was loading.", 409, "HOST_CHANGED");
    }
    return result;
  } catch (error) {
    throw fromHostError(error);
  }
}

/**
 * Sends one change to a host: the one the operation pinned, which must still be bound, else
 * nothing is sent (`HOST_CHANGED`). A refusal the host names (`BOTS_DENIED`) is certain and
 * keeps its code. Anything else once the request may have left, a dropped connection or a host
 * swapped while it was out, is an uncertain outcome (`unknownCode`, 409): the screen checks before
 * trying again and never repeats the change by itself.
 */
export async function sendToHost<Result>(
  unknownCode: string,
  send: (client: SeamClient) => Promise<Result>,
  host: SeamHost = requireHost(),
): Promise<Result> {
  if (bound !== host) throw hostChanged();
  let result: Result;
  try {
    result = await send(host.client);
  } catch (error) {
    const refusal = fromHostError(error);
    if (refusal.code) throw refusal;
    throw outcomeUnknown(unknownCode);
  }
  if (bound !== host) throw outcomeUnknown(unknownCode);
  return result;
}
