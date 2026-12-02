import type { DotsData } from "../model";

/** A request older than this is refused: the person has moved on. */
export const BOT_CALL_REQUEST_LIFETIME_MS = 60_000;
/** How long to wait for the system call's audio before starting voice anyway. */
export const BOT_CALL_AUDIO_WAIT_MS = 4_000;
const MAX_BOTS = 64;

export interface BotCallRequest {
  botId: string;
  /** Milliseconds since 1970, from the intent. */
  requestedAt: number;
  /** Present only for a system (CallKit) call. */
  callId: string | null;
}

export interface BotCallTarget {
  dotId: string;
  serverId: string;
  agentId: string;
  voice?: string;
}

export type BotCallRefusal =
  | "BOT_CALL_EXPIRED"
  | "BOT_CALL_UNKNOWN_BOT"
  | "BOT_CALL_CONSENT"
  | "BOT_CALL_VOICE_UNAVAILABLE"
  | "BOT_CALL_BUSY"
  | "BOT_CALL_COMPUTER_UNAVAILABLE"
  | "BOT_CALL_NOT_READY";

export type BotCallDecision =
  | { kind: "wait" }
  | { kind: "refuse"; code: BotCallRefusal; message: string }
  | { kind: "start"; target: BotCallTarget };

export function parseBotCallRequest(value: unknown): BotCallRequest | null {
  if (!value || typeof value !== "object") return null;
  const { botId, requestedAt, callId } = value as Record<string, unknown>;
  if (typeof botId !== "string" || !botId || botId.length > 200) return null;
  if (typeof requestedAt !== "number" || !Number.isFinite(requestedAt)) return null;
  return {
    botId,
    requestedAt,
    callId: typeof callId === "string" && callId.length <= 64 ? callId : null,
  };
}

/** The Bot's newest saved chat on a computer, which is what the call button calls. */
export function botCallTarget(data: DotsData, botId: string): BotCallTarget | null {
  const dot = data.dots.find((row) => row.id === botId);
  if (!dot) return null;
  const chat = data.chats
    .toReversed()
    .find((row) => row.dotId === dot.id && !row.archivedAt && row.serverId && row.agentId);
  if (!chat?.serverId || !chat.agentId) return null;
  return {
    dotId: dot.id,
    serverId: chat.serverId,
    agentId: chat.agentId,
    ...(dot.voice ? { voice: dot.voice } : {}),
  };
}

/** Names offered to Siri and Shortcuts: only Bots that can be called. */
export function callableBots(data: DotsData): { id: string; name: string }[] {
  return data.dots
    .filter((dot) => dot.name.trim() && botCallTarget(data, dot.id))
    .slice(0, MAX_BOTS)
    .map((dot) => ({ id: dot.id, name: dot.name.trim() }));
}

export interface BotCallFacts {
  request: BotCallRequest;
  now: number;
  /** The app's access gate admits it now. */
  admitted: boolean;
  /** Saved Bots, or null while they load. */
  data: DotsData | null;
  /** Third-party AI consent for managed voice, as the call button requires. */
  consent: boolean;
  voice: { available: boolean; activeCall: boolean };
  computerConnected(serverId: string): boolean;
  /** The computer's reason voice cannot start, or null when it can. */
  voiceReadiness(serverId: string): string | null;
  /** Whether a system call's audio is ready; true when there is no system call. */
  audioReady: boolean;
}

const refuse = (code: BotCallRefusal, message: string): BotCallDecision => ({
  kind: "refuse",
  code,
  message,
});

/**
 * Whether a spoken or tapped "call this Bot" may start voice now. It applies the same checks as
 * the call button, after the access gate, and never starts a second call.
 */
export function decideBotCall(facts: BotCallFacts): BotCallDecision {
  const age = facts.now - facts.request.requestedAt;
  const expired = age > BOT_CALL_REQUEST_LIFETIME_MS || age < -5_000;
  // Waiting ends with the request: a computer that never connects is reported as such.
  if (!facts.admitted || !facts.data)
    return expired
      ? refuse("BOT_CALL_EXPIRED", "That call request was too old. Ask again.")
      : { kind: "wait" };
  if (expired) return refuse("BOT_CALL_EXPIRED", "That call request was too old. Ask again.");
  const target = botCallTarget(facts.data, facts.request.botId);
  if (!target)
    return refuse(
      "BOT_CALL_UNKNOWN_BOT",
      "This Bot has no chat on a computer yet. Open it and send a message first.",
    );
  if (!facts.consent)
    return refuse("BOT_CALL_CONSENT", "Allow managed voice in Settings before calling a Bot.");
  if (!facts.voice.available)
    return refuse("BOT_CALL_VOICE_UNAVAILABLE", "Voice is unavailable on this device.");
  if (facts.voice.activeCall)
    return refuse("BOT_CALL_BUSY", "End the active call before calling a Bot.");
  if (!facts.computerConnected(target.serverId))
    return age > BOT_CALL_REQUEST_LIFETIME_MS / 2
      ? refuse("BOT_CALL_COMPUTER_UNAVAILABLE", "Amble could not reach this Bot's computer.")
      : { kind: "wait" };
  const readiness = facts.voiceReadiness(target.serverId);
  if (readiness) return refuse("BOT_CALL_NOT_READY", readiness);
  if (!facts.audioReady && age < BOT_CALL_AUDIO_WAIT_MS) return { kind: "wait" };
  return { kind: "start", target };
}
